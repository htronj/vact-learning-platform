-- T023.1: Core Question Bank tables per Word §31, §39, T004.2, T004.3, and T004.4.
-- Keeps all question authoring tables in `core` (outside Data API exposure).
-- Answer keys and scoring rules belong in `private.question_answer_keys` (T023.2).

create table core.questions (
  id uuid primary key default gen_random_uuid(),
  -- No cascade: deleting a profile must not silently remove authored questions.
  created_by uuid not null default auth.uid() references core.profiles (user_id),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_questions_created_by on core.questions (created_by);

-- A signed-in caller is always recorded as the author on insert, timestamps
-- come from the database clock, and authorship cannot be reassigned on update.
-- Without a JWT (seed, maintenance), the supplied author is kept and validated by FK.
create function private.touch_question()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'question author cannot change' using errcode = '42501';
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_question() from public, anon, authenticated, service_role;

create trigger questions_touch
  before insert or update on core.questions
  for each row execute function private.touch_question();

alter table core.questions enable row level security;
revoke all on table core.questions from public, anon, authenticated, service_role;

create table core.question_versions (
  id uuid primary key default gen_random_uuid(),
  -- No cascade: historical versions and references must never be dropped silently.
  question_id uuid not null references core.questions (id),
  version_no integer not null default 1 check (version_no > 0),
  subject_id uuid not null references core.subjects (id),
  -- Optional FK to core.question_group_versions (id) will be added in T025.1.
  group_version_id uuid,
  content text not null check (btrim(content) <> ''),
  difficulty text check (difficulty in ('easy', 'medium', 'hard')),
  explanation text,
  hint text,
  estimated_seconds integer check (estimated_seconds is null or estimated_seconds > 0),
  created_at timestamptz not null default now(),
  constraint uq_question_versions_question_version unique (question_id, version_no)
);

-- Index per Word §39; uq_question_versions_question_version already covers question_id lookups.
create index idx_question_versions_subject_difficulty
  on core.question_versions (subject_id, difficulty);

alter table core.question_versions enable row level security;
revoke all on table core.question_versions from public, anon, authenticated, service_role;

create table core.question_options (
  id uuid primary key default gen_random_uuid(),
  -- No cascade: options belong to immutable published versions once referenced.
  question_version_id uuid not null references core.question_versions (id),
  content text not null check (btrim(content) <> ''),
  sort_order integer not null check (sort_order > 0),
  -- Target of the composite FK from private.question_answer_keys (T023.2).
  constraint uq_question_options_version_option unique (question_version_id, id),
  constraint uq_question_options_version_order unique (question_version_id, sort_order)
);

alter table core.question_options enable row level security;
revoke all on table core.question_options from public, anon, authenticated, service_role;
