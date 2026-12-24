-- T023.2 (🔒): Isolated private answer keys table per Word §31, §38, §39, T004.2, T004.3, T004.4.
-- Stored strictly in schema `private` (outside Data API exposure and outside `gen:types --schema api,core`).
-- The composite FK guarantees an answer key can only reference an option belonging to the exact same question_version_id.

create table private.question_answer_keys (
  -- PK and FK: at most one authoritative answer key per question version.
  question_version_id uuid primary key references core.question_versions (id),
  correct_option_id uuid not null,
  -- Open version identifier until the rubric entity is finalized (T004.4 / T029.2).
  scoring_rule_version text not null default 'v1' check (btrim(scoring_rule_version) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- No cascade: deleting a referenced option or version must be blocked.
  constraint fk_question_answer_keys_version_option
    foreign key (question_version_id, correct_option_id)
    references core.question_options (question_version_id, id)
);

-- Keep created_at immutable and stamp updated_at using the database clock.
create function private.touch_question_answer_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_question_answer_key() from public, anon, authenticated, service_role;

create trigger question_answer_keys_touch
  before insert or update on private.question_answer_keys
  for each row execute function private.touch_question_answer_key();

-- Defense in depth: enable RLS and revoke all privileges even inside schema `private`.
alter table private.question_answer_keys enable row level security;
revoke all on table private.question_answer_keys from public, anon, authenticated, service_role;
