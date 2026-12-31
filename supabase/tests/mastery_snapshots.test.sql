-- T042.4 / T042.6: Verify `core.mastery_snapshots` schema, RLS/zero Data API grants,
-- >= 10 distinct answered-question threshold (repeats never inflate distinct count),
-- exact M = 0.6A + 0.4R computation, and multi-day daily snapshots.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

-- 1. Table exists in core with RLS enabled and zero direct Data API privileges/policies.
select ok(
  exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'core'
      and c.relname = 'mastery_snapshots'
      and c.relrowsecurity = true
  ),
  'core.mastery_snapshots exists with RLS enabled'
);

select ok(
  not has_any_column_privilege('anon', 'core.mastery_snapshots', 'SELECT')
    and not has_any_column_privilege('authenticated', 'core.mastery_snapshots', 'SELECT')
    and not has_any_column_privilege('service_role', 'core.mastery_snapshots', 'SELECT')
    and not has_table_privilege('anon', 'core.mastery_snapshots', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('authenticated', 'core.mastery_snapshots', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('service_role', 'core.mastery_snapshots', 'INSERT, UPDATE, DELETE')
    and not exists (
      select 1
      from pg_policies
      where schemaname = 'core'
        and tablename = 'mastery_snapshots'
        and roles && array['public', 'anon', 'authenticated', 'service_role']::name[]
    ),
  'Direct Data API privileges and policies are absent on core.mastery_snapshots'
);

-- Seed 1 topic + 11 published questions (each weight 1.0 on Topic M) + 4 exams:
--   E_9: Q1..Q9 (9 distinct)
--   E_REPEAT: Q1 (repeat of Q1; still 9 distinct)
--   E_Q10: Q10 (reaches 10 distinct -> Day 1 snapshot)
--   E_Q11: Q11 (11 distinct -> Day 2 snapshot)
do $$
declare
  v_math uuid;
  v_teacher uuid := '00000000-0000-4000-8000-000000000003';
  v_s1 uuid := '00000000-0000-4000-8000-000000424001';
  v_student_role uuid;
  v_tm uuid := '00000000-0000-4000-8000-000000424101';
  v_qvs uuid[] := '{}'::uuid[];
  v_qid uuid;
  v_qvid uuid;
  v_o1 uuid;
  v_o2 uuid;
  v_eid uuid;
  v_evid uuid;
  v_sec uuid;
begin
  select id into v_math from core.subjects where code = 'math';
  select id into v_student_role from core.roles where name = 'Student';

  insert into auth.users (id, aud, role, email)
  values (v_s1, 'authenticated', 'authenticated', 't0424-s1@example.test');
  insert into core.profiles (user_id, full_name)
  values (v_s1, 'T042.4 Student 1')
  on conflict (user_id) do update set full_name = excluded.full_name;
  insert into core.user_roles (user_id, role_id)
  values (v_s1, v_student_role)
  on conflict (user_id, role_id) do nothing;

  insert into core.topics (id, subject_id, name, sort_order, status)
  values (v_tm, v_math, 'T042.4 Mastery Topic', 301, 'published');

  for i in 1..11 loop
    v_qid := ('00000000-0000-4000-8000-0000004242' || lpad(i::text, 2, '0'))::uuid;
    v_qvid := ('00000000-0000-4000-8000-0000004243' || lpad(i::text, 2, '0'))::uuid;
    v_o1 := ('00000000-0000-4000-8000-0000004244' || lpad(i::text, 2, '0'))::uuid;
    v_o2 := ('00000000-0000-4000-8000-0000004245' || lpad(i::text, 2, '0'))::uuid;

    insert into core.questions (id, created_by, status) values (v_qid, v_teacher, 'draft');
    insert into core.question_versions (id, question_id, version_no, subject_id, content, difficulty, version_status)
    values (v_qvid, v_qid, 1, v_math, 'T042.4 Q' || i, 'medium', 'draft');
    insert into core.question_options (id, question_version_id, content, sort_order)
    values (v_o1, v_qvid, 'A', 1), (v_o2, v_qvid, 'B', 2);
    insert into private.question_answer_keys (question_version_id, correct_option_id)
    values (v_qvid, v_o1);
    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values (v_qvid, v_tm, 1.0000, true);
    update core.question_versions set version_status = 'published' where id = v_qvid;
    update core.questions set status = 'published' where id = v_qid;

    v_qvs := array_append(v_qvs, v_qvid);
  end loop;

  -- Helper loop to create E1 (Q1..Q9), E2 (Q1), E3 (Q10), E4 (Q11).
  for ex in 1..4 loop
    v_eid := ('00000000-0000-4000-8000-00000042460' || ex)::uuid;
    v_evid := ('00000000-0000-4000-8000-00000042470' || ex)::uuid;
    insert into core.exams (id, title, exam_type, created_by, status)
    values (v_eid, 'T042.4 Exam ' || ex, 'full_mock', v_teacher, 'draft');
    insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, scoring_method)
    values (v_evid, v_eid, 1, 'draft', 15, 'vact_standard');
    insert into core.exam_sections (exam_version_id, subject_id, title, sort_order)
    values (v_evid, v_math, 'Toán học', 1) returning id into v_sec;

    if ex = 1 then
      for j in 1..9 loop
        insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
        values (v_sec, v_qvs[j], 10.00, j);
      end loop;
    elsif ex = 2 then
      insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
      values (v_sec, v_qvs[1], 10.00, 1);
    elsif ex = 3 then
      insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
      values (v_sec, v_qvs[10], 10.00, 1);
    else
      insert into core.exam_questions (exam_section_id, question_version_id, points, sort_order)
      values (v_sec, v_qvs[11], 10.00, 1);
    end if;

    update core.exam_versions set version_status = 'published', published_at = now() where id = v_evid;
    update core.exams set status = 'published' where id = v_eid;
  end loop;

  perform set_config('test.s1', v_s1::text, true);
  perform set_config('test.tm', v_tm::text, true);
end;
$$;

create function pg_temp.submit_exam(
  p_ex_num integer,
  p_tag text,
  p_correct_limit integer
)
returns void
language plpgsql
as $$
declare
  v_eid uuid := ('00000000-0000-4000-8000-00000042460' || p_ex_num)::uuid;
  v_evid uuid := ('00000000-0000-4000-8000-00000042470' || p_ex_num)::uuid;
  v_aid uuid;
  v_items jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', current_setting('test.s1'))::text, true);
  execute 'set local role authenticated';
  select attempt_id into v_aid from api.start_attempt(v_eid, 'EXAM', v_evid);
  execute 'reset role';

  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'attempt_question_id', p.aq_id,
      'selected_option_id', case when p.rn <= p_correct_limit then p.ok_id else p.wrong_id end,
      'is_marked', false
    ) order by p.rn
  )
  into v_items
  from (
    select
      aq.id as aq_id,
      aq.sort_order as rn,
      k.correct_option_id as ok_id,
      (
        select qo.id from core.question_options qo
        where qo.question_version_id = aq.question_version_id
          and qo.id <> k.correct_option_id
        limit 1
      ) as wrong_id
    from core.attempt_questions aq
    join private.question_answer_keys k on k.question_version_id = aq.question_version_id
    where aq.attempt_id = v_aid
  ) p;

  execute 'set local role authenticated';
  perform api.save_attempt_answers(v_aid, 0, v_items, 't0424-save-' || p_tag, repeat('a', 64));
  perform api.submit_attempt(v_aid, 't0424-sub-' || p_tag, repeat('b', 64));
  execute 'reset role';
end;
$$;

-- Submit 9 distinct (Q1..Q9: 6 correct, 3 wrong) + repeat Q1 wrong 2 times (total answered = 11, distinct = 9!).
select pg_temp.submit_exam(1, 'e1', 6);
select pg_temp.submit_exam(2, 'r1', 0);
select pg_temp.submit_exam(2, 'r2', 0);

select is(
  (select mastery_score from core.student_topic_stats where user_id = current_setting('test.s1')::uuid and topic_id = current_setting('test.tm')::uuid),
  null::numeric(5,2),
  'Below 10 distinct questions (even with 11 total answers), mastery_score stays NULL'
);

select is(
  (select count(*)::integer from core.mastery_snapshots where user_id = current_setting('test.s1')::uuid),
  0,
  'No mastery_snapshots row is written below 10 distinct questions'
);

-- Submit Q10 (correct): now 10 distinct answered questions!
-- Hand calculation:
--   Cumulative (student_topic_stats): 6 (e1) + 0 (r1) + 0 (r2) + 1 (q10) = 7 correct / 12 answered = 58.33%
--   Recent distinct (Q1..Q10 latest): Q1=wrong(r2), Q2..Q6=correct(5), Q7..Q9=wrong(3), Q10=correct(1) -> 6 / 10 = 60.00%
--   M = 0.6 * 58.33 + 0.4 * 60.00 = 34.998 + 24.000 = 58.998 -> 59.00
select pg_temp.submit_exam(3, 'q10', 1);

select results_eq(
  $$select mastery_score
    from core.student_topic_stats
    where user_id = current_setting('test.s1')::uuid
      and topic_id = current_setting('test.tm')::uuid$$,
  $$values (59.00::numeric(5,2))$$,
  'At 10 distinct questions, student_topic_stats.mastery_score equals exact 0.6*58.33 + 0.4*60.00 = 59.00'
);

select results_eq(
  $$select mastery_score, distinct_questions_count
    from core.mastery_snapshots
    where user_id = current_setting('test.s1')::uuid
      and topic_id = current_setting('test.tm')::uuid$$,
  $$values (59.00::numeric(5,2), 10)$$,
  'Day 1 mastery_snapshots row stores 59.00 with distinct_questions_count = 10'
);

-- Shift Day 1 snapshot to previous UTC day, then submit Q11 (correct) to verify 2 daily snapshots!
update core.mastery_snapshots
set snapshot_date = snapshot_date - 1
where user_id = current_setting('test.s1')::uuid
  and topic_id = current_setting('test.tm')::uuid;

-- Hand calculation after Q11 (correct):
--   Cumulative: 8 / 13 = 61.54%
--   Recent distinct (Q1..Q11 latest): 7 / 11 = 63.64%
--   M = 0.6 * 61.54 + 0.4 * 63.64 = 36.924 + 25.456 = 62.380 -> 62.38
select pg_temp.submit_exam(4, 'q11', 1);

select is(
  (select count(*)::integer from core.mastery_snapshots where user_id = current_setting('test.s1')::uuid and topic_id = current_setting('test.tm')::uuid),
  2,
  'Two consecutive UTC days produce 2 distinct daily mastery_snapshots rows'
);

select results_eq(
  $$select distinct_questions_count, mastery_score
    from core.mastery_snapshots
    where user_id = current_setting('test.s1')::uuid
      and topic_id = current_setting('test.tm')::uuid
    order by snapshot_date asc$$,
  $$values (10, 59.00::numeric(5,2)), (11, 62.38::numeric(5,2))$$,
  'Multi-day mastery_snapshots rows preserve Day 1 (59.00) and record Day 2 (62.38)'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
