-- T052.3 & T052.4: Resolve student mistakes on correct retry without deleting
-- history, maintain `core.review_schedules` spaced-repetition state
-- (`1 -> 3 -> 7 -> 14 -> 30` days), and preserve strict least-privilege grants,
-- owner-scoped RLS, and atomic rollback inside `api.submit_attempt` / expiry.
-- Note for T053.1: `core.review_schedules` and `core.student_mistakes` are
-- updated at finalize time even before `score_release_at`; read RPCs MUST gate
-- visibility, counts, timestamps, and schedule metadata against
-- `score_release_at` (and explanations/answers against `feedback_release_at`).

grant select (
  user_id,
  question_id,
  next_review_at,
  interval_days,
  repetition_count
) on table core.review_schedules to attempt_grader;

grant insert (
  user_id,
  question_id,
  next_review_at,
  interval_days,
  repetition_count
) on table core.review_schedules to attempt_grader;

grant update (
  next_review_at,
  interval_days,
  repetition_count
) on table core.review_schedules to attempt_grader;

create policy attempt_grader_review_schedules_read on core.review_schedules
  for select to attempt_grader
  using (user_id = (select private.current_user_id()));

create policy attempt_grader_review_schedules_insert on core.review_schedules
  for insert to attempt_grader
  with check (
    user_id = (select private.current_user_id())
    and exists (
      select 1
      from core.student_mistakes as m
      where m.user_id = core.review_schedules.user_id
        and m.question_id = core.review_schedules.question_id
    )
    and exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      join core.question_versions as qv on qv.id = aq.question_version_id
      join core.attempt_answers as aa on aa.attempt_question_id = aq.id
      where a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and qv.question_id = core.review_schedules.question_id
        and aa.selected_option_id is not null
        and aa.is_correct is not null
    )
  );

create policy attempt_grader_review_schedules_update on core.review_schedules
  for update to attempt_grader
  using (user_id = (select private.current_user_id()))
  with check (
    user_id = (select private.current_user_id())
    and exists (
      select 1
      from core.student_mistakes as m
      where m.user_id = core.review_schedules.user_id
        and m.question_id = core.review_schedules.question_id
    )
    and exists (
      select 1
      from core.attempt_questions as aq
      join core.attempts as a on a.id = aq.attempt_id
      join core.question_versions as qv on qv.id = aq.question_version_id
      join core.attempt_answers as aa on aa.attempt_question_id = aq.id
      where a.user_id = (select private.current_user_id())
        and a.status in ('EXPIRED', 'GRADED')
        and a.raw_score is not null
        and qv.question_id = core.review_schedules.question_id
        and aa.selected_option_id is not null
        and aa.is_correct is not null
    )
  );

-- Record wrong answers, resolve previously wrong questions on pure-correct
-- retries (never deleting history), and update `core.review_schedules` in
-- deterministic `question_id` order. Wrong takes priority over correct when
-- both appear for the same `question_id` within a single attempt.
-- Out-of-order attempts compare against both `student_mistakes.resolved_at`
-- and the latest schedule event (`next_review_at - make_interval(days => interval_days)`)
-- so delayed attempts after >= 2 correct retries cannot clobber newer state.
create or replace function private.record_attempt_mistakes(
  p_attempt_id uuid,
  p_finalized_at timestamptz
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select private.current_user_id());
  v_item record;
  v_should_reset_schedule boolean;
  v_resolved_qid uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_attempt_id is null or p_finalized_at is null then
    raise exception 'attempt_id and finalized_at are required' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from core.attempts as a
    where a.id = p_attempt_id
      and a.user_id = v_uid
      and a.status in ('EXPIRED', 'GRADED')
      and a.raw_score is not null
  ) then
    raise exception 'finalized attempt not found for mistakes' using errcode = '55000';
  end if;

  for v_item in
    select
      qv.question_id,
      count(*) filter (where aa.is_correct is false)::integer as wrong_inc,
      count(*) filter (where aa.is_correct is true)::integer as correct_inc,
      (array_agg(aq.id order by aq.sort_order desc, aq.id desc) filter (where aa.is_correct is false))[1] as latest_wrong_aq_id
    from core.attempt_questions as aq
    join core.question_versions as qv
      on qv.id = aq.question_version_id
    join core.attempt_answers as aa
      on aa.attempt_question_id = aq.id
    where aq.attempt_id = p_attempt_id
      and aa.selected_option_id is not null
      and aa.is_correct is not null
    group by qv.question_id
    order by qv.question_id asc
  loop
    if v_item.wrong_inc > 0 then
      v_should_reset_schedule := false;

      insert into core.student_mistakes (
        user_id,
        question_id,
        latest_wrong_attempt_question_id,
        wrong_count,
        last_wrong_at,
        resolved_at
      )
      values (
        v_uid,
        v_item.question_id,
        v_item.latest_wrong_aq_id,
        v_item.wrong_inc,
        p_finalized_at,
        null
      )
      on conflict (user_id, question_id) do update
        set
          wrong_count = core.student_mistakes.wrong_count + excluded.wrong_count,
          latest_wrong_attempt_question_id = case
            when excluded.last_wrong_at >= core.student_mistakes.last_wrong_at
              and (
                core.student_mistakes.resolved_at is null
                or excluded.last_wrong_at >= greatest(
                  core.student_mistakes.resolved_at,
                  coalesce(
                    (
                      select r.next_review_at - pg_catalog.make_interval(days => r.interval_days)
                      from core.review_schedules as r
                      where r.user_id = core.student_mistakes.user_id
                        and r.question_id = core.student_mistakes.question_id
                    ),
                    core.student_mistakes.resolved_at
                  )
                )
              )
              then excluded.latest_wrong_attempt_question_id
            else core.student_mistakes.latest_wrong_attempt_question_id
          end,
          last_wrong_at = case
            when excluded.last_wrong_at >= core.student_mistakes.last_wrong_at
              and (
                core.student_mistakes.resolved_at is null
                or excluded.last_wrong_at >= greatest(
                  core.student_mistakes.resolved_at,
                  coalesce(
                    (
                      select r.next_review_at - pg_catalog.make_interval(days => r.interval_days)
                      from core.review_schedules as r
                      where r.user_id = core.student_mistakes.user_id
                        and r.question_id = core.student_mistakes.question_id
                    ),
                    core.student_mistakes.resolved_at
                  )
                )
              )
              then excluded.last_wrong_at
            else core.student_mistakes.last_wrong_at
          end,
          resolved_at = case
            when core.student_mistakes.resolved_at is null
              or excluded.last_wrong_at >= greatest(
                core.student_mistakes.resolved_at,
                coalesce(
                  (
                    select r.next_review_at - pg_catalog.make_interval(days => r.interval_days)
                    from core.review_schedules as r
                    where r.user_id = core.student_mistakes.user_id
                      and r.question_id = core.student_mistakes.question_id
                  ),
                  core.student_mistakes.resolved_at
                )
              )
              then null
            else core.student_mistakes.resolved_at
          end
      returning (last_wrong_at = p_finalized_at and resolved_at is null)
      into v_should_reset_schedule;

      if v_should_reset_schedule then
        insert into core.review_schedules (
          user_id,
          question_id,
          next_review_at,
          interval_days,
          repetition_count
        )
        values (
          v_uid,
          v_item.question_id,
          p_finalized_at + interval '1 day',
          1,
          0
        )
        on conflict (user_id, question_id) do update
          set
            next_review_at = excluded.next_review_at,
            interval_days = 1,
            repetition_count = 0
          where p_finalized_at >= (
            core.review_schedules.next_review_at
            - pg_catalog.make_interval(days => core.review_schedules.interval_days)
          );
      end if;
    elsif v_item.correct_inc > 0 then
      v_resolved_qid := null;

      update core.student_mistakes as m
      set resolved_at = coalesce(m.resolved_at, p_finalized_at)
      where m.user_id = v_uid
        and m.question_id = v_item.question_id
        and p_finalized_at >= m.last_wrong_at
        and (
          m.resolved_at is null
          or p_finalized_at >= greatest(
            m.resolved_at,
            coalesce(
              (
                select r.next_review_at - pg_catalog.make_interval(days => r.interval_days)
                from core.review_schedules as r
                where r.user_id = m.user_id
                  and r.question_id = m.question_id
              ),
              m.resolved_at
            )
          )
        )
      returning m.question_id
      into v_resolved_qid;

      if v_resolved_qid is not null then
        insert into core.review_schedules (
          user_id,
          question_id,
          next_review_at,
          interval_days,
          repetition_count
        )
        values (
          v_uid,
          v_item.question_id,
          p_finalized_at + interval '3 days',
          3,
          1
        )
        on conflict (user_id, question_id) do update
          set
            interval_days = case
              when core.review_schedules.interval_days < 3 then 3
              when core.review_schedules.interval_days < 7 then 7
              when core.review_schedules.interval_days < 14 then 14
              else 30
            end,
            repetition_count = core.review_schedules.repetition_count + 1,
            next_review_at = p_finalized_at + pg_catalog.make_interval(
              days => case
                when core.review_schedules.interval_days < 3 then 3
                when core.review_schedules.interval_days < 7 then 7
                when core.review_schedules.interval_days < 14 then 14
                else 30
              end
            )
          where p_finalized_at >= (
            core.review_schedules.next_review_at
            - pg_catalog.make_interval(days => core.review_schedules.interval_days)
          );
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function private.record_attempt_mistakes(uuid, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function private.record_attempt_mistakes(uuid, timestamptz)
  to attempt_grader;
