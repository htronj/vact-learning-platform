-- T022.2: learners write their own progress through api.set_lesson_progress
-- (SECURITY INVOKER), so they need these column grants. Timestamps are not
-- granted: the trigger below sets them, so a direct write cannot backdate a
-- completion.
grant insert (user_id, lesson_id, status, progress_percent),
  update (status, progress_percent)
  on core.lesson_progress to authenticated;

create function private.stamp_lesson_progress()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.status = 'completed' then
    new.progress_percent := 100;
    new.completed_at := case
      when tg_op = 'UPDATE' and old.status = 'completed' then old.completed_at
      else now()
    end;
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;

revoke all on function private.stamp_lesson_progress() from public, anon, authenticated, service_role;

create trigger lesson_progress_stamp
  before insert or update on core.lesson_progress
  for each row execute function private.stamp_lesson_progress();

create policy lesson_progress_insert_own on core.lesson_progress
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from api.lessons as l where l.id = lesson_progress.lesson_id)
  );

create policy lesson_progress_update_own on core.lesson_progress
  for update to authenticated using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from api.lessons as l where l.id = lesson_progress.lesson_id)
  );

create function api.set_lesson_progress(
  p_lesson_id uuid,
  p_progress_percent numeric,
  p_completed boolean
)
returns table (
  lesson_id uuid,
  status text,
  progress_percent numeric,
  completed_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
-- Resolve the conflict target's lesson_id as a column of the target table.
#variable_conflict use_column
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise insufficient_privilege using message = 'Authentication required';
  end if;

  if not exists (select 1 from api.lessons as l where l.id = p_lesson_id) then
    raise no_data_found using message = 'Lesson not found';
  end if;

  -- numeric(5,2) would round extra decimals (100.004 -> 100.00), so they
  -- are rejected rather than stored as an unfinished 100 %.
  if p_completed is not true
    and (p_progress_percent is null
      or p_progress_percent not between 0 and 100
      or p_progress_percent <> round(p_progress_percent, 2)) then
    raise check_violation using message = 'Progress must be between 0 and 100';
  end if;

  return query
  -- The stamp trigger sets updated_at and completed_at (kept on a repeated
  -- completion, cleared when back in progress).
  insert into core.lesson_progress as progress (
    user_id, lesson_id, status, progress_percent
  ) values (
    v_user_id, p_lesson_id,
    case when p_completed then 'completed' else 'in_progress' end,
    case when p_completed then 100 else p_progress_percent end
  )
  on conflict (user_id, lesson_id) do update set
    status = excluded.status,
    progress_percent = excluded.progress_percent
  returning progress.lesson_id, progress.status, progress.progress_percent,
    progress.completed_at, progress.updated_at;
end;
$$;

revoke all on function api.set_lesson_progress(uuid, numeric, boolean) from public, anon, authenticated, service_role;
grant execute on function api.set_lesson_progress(uuid, numeric, boolean) to authenticated;
