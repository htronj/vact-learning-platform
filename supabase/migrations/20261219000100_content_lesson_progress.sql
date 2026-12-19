-- T022.1: per-learner lesson progress (Word §30, §39; ERD T004.1).
-- Decisions recorded in docs/decisions.md (T022): the composite primary key
-- (user_id, lesson_id) is the upsert key; status is 'in_progress' or
-- 'completed', and completion always means 100 % with a completion time.
-- Writes arrive with the T022.2 RPC, which takes the learner from the token;
-- until then learners can only read their own rows.
create table core.lesson_progress (
  user_id uuid not null references core.profiles (user_id) on delete cascade,
  lesson_id uuid not null references core.lessons (id) on delete cascade,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed')),
  progress_percent numeric(5, 2) not null default 0
    check (progress_percent >= 0 and progress_percent <= 100),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id),
  constraint lesson_progress_completion check (
    (status = 'completed' and progress_percent = 100 and completed_at is not null)
    or (status = 'in_progress' and completed_at is null)
  )
);

-- The primary key covers per-learner reads; this one serves lesson deletes
-- and per-lesson statistics.
create index idx_lesson_progress_lesson on core.lesson_progress (lesson_id);

alter table core.lesson_progress enable row level security;
revoke all on table core.lesson_progress from public, anon, authenticated, service_role;
grant select on core.lesson_progress to authenticated;

create policy lesson_progress_read_own on core.lesson_progress
  for select to authenticated using (user_id = (select auth.uid()));
