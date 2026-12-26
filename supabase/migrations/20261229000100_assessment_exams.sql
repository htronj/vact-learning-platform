-- T031.1: Core Assessment exam authoring tables (`core.exams`,
-- `core.exam_versions`, `core.exam_sections`, `core.exam_questions`) per
-- Word §32, §39, T004.2, T004.3, and T004.4.
-- Keeps all exam tables inside schema `core` (outside Data API exposure) with
-- RLS enabled and least-privilege grants. Publishing RPC, immutability
-- triggers, and access RPCs belong to T031.2 and T031.3.

create table core.exams (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> ''),
  description text,
  exam_type text not null default 'full_mock'
    check (exam_type in ('full_mock', 'section_mock', 'topic_practice', 'diagnostic')),
  -- No cascade: deleting a profile must not silently remove authored exams.
  created_by uuid not null default private.current_user_id()
    references core.profiles (user_id),
  status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_exams_created_by on core.exams (created_by);

-- Signed-in callers are always recorded as the author on insert, timestamps
-- come from the database clock, and authorship cannot be reassigned on update.
-- Without a JWT (seed, maintenance), the supplied author is kept and checked by FK.
create function private.touch_exam()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(private.current_user_id(), new.created_by);
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'exam author cannot change' using errcode = '42501';
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_exam()
  from public, anon, authenticated, service_role;

create trigger exams_touch
  before insert or update on core.exams
  for each row execute function private.touch_exam();

alter table core.exams enable row level security;
revoke all on table core.exams from public, anon, authenticated, service_role;

create table core.exam_versions (
  id uuid primary key default gen_random_uuid(),
  -- No cascade: historical exam versions must never be dropped silently.
  exam_id uuid not null references core.exams (id),
  version_no integer not null default 1 check (version_no > 0),
  version_status text not null default 'draft'
    check (version_status in ('draft', 'published', 'archived')),
  -- Null represents an untimed exam/practice blueprint; timed exams must be > 0.
  duration_minutes integer check (duration_minutes is null or duration_minutes > 0),
  scoring_method text not null default 'vact_standard'
    check (scoring_method in ('vact_standard', 'topic_unit')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  constraint uq_exam_versions_exam_version unique (exam_id, version_no),
  constraint ck_exam_versions_published_at check (
    (version_status = 'published' and published_at is not null)
    or (version_status = 'draft' and published_at is null)
    or version_status = 'archived'
  )
);

-- At most one active draft version may be open per exam at any time.
create unique index uq_exam_versions_one_draft
  on core.exam_versions (exam_id)
  where version_status = 'draft';

alter table core.exam_versions enable row level security;
revoke all on table core.exam_versions from public, anon, authenticated, service_role;

create table core.exam_sections (
  id uuid primary key default gen_random_uuid(),
  exam_version_id uuid not null references core.exam_versions (id),
  subject_id uuid not null references core.subjects (id),
  title text not null check (btrim(title) <> ''),
  sort_order integer not null check (sort_order > 0),
  constraint uq_exam_sections_version_order unique (exam_version_id, sort_order)
);

create index idx_exam_sections_subject on core.exam_sections (subject_id);

alter table core.exam_sections enable row level security;
revoke all on table core.exam_sections from public, anon, authenticated, service_role;

create table core.exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_section_id uuid not null references core.exam_sections (id),
  -- Pins exact question_version_id so historical exams survive future edits.
  question_version_id uuid not null references core.question_versions (id),
  points numeric(6, 2) not null check (points > 0),
  sort_order integer not null check (sort_order > 0),
  constraint uq_exam_questions_section_order unique (exam_section_id, sort_order),
  constraint uq_exam_questions_section_question_version unique (exam_section_id, question_version_id)
);

create index idx_exam_questions_question_version
  on core.exam_questions (question_version_id);

alter table core.exam_questions enable row level security;
revoke all on table core.exam_questions from public, anon, authenticated, service_role;
