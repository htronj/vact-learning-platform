-- T025.1: Versioned shared stimulus tables (`core.question_groups`,
-- `core.question_group_versions`) and FK from `core.question_versions.group_version_id`
-- per Word §31, §39. All tables stay in `core` (outside Data API exposure) with
-- RLS enabled and least-privilege grants. RPCs and immutability belong to T025.2.

create table core.question_groups (
  id uuid primary key default gen_random_uuid(),
  -- No cascade: deleting a profile must not silently remove authored stimulus groups.
  created_by uuid not null default auth.uid() references core.profiles (user_id),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_question_groups_created_by on core.question_groups (created_by);

-- Mirror private.touch_question() so signed-in authors cannot spoof created_by,
-- timestamps come from the database clock, and ownership cannot be reassigned.
create function private.touch_question_group()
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
    raise exception 'question group author cannot change' using errcode = '42501';
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_question_group()
  from public, anon, authenticated, service_role;

create trigger question_groups_touch
  before insert or update on core.question_groups
  for each row execute function private.touch_question_group();

alter table core.question_groups enable row level security;
revoke all on table core.question_groups from public, anon, authenticated, service_role;

create table core.question_group_versions (
  id uuid primary key default gen_random_uuid(),
  -- No cascade: historical stimulus versions must never be dropped silently.
  group_id uuid not null references core.question_groups (id),
  version_no integer not null default 1 check (version_no > 0),
  version_status text not null default 'draft'
    check (version_status in ('draft', 'published', 'archived')),
  title text check (title is null or btrim(title) <> ''),
  content text not null check (btrim(content) <> ''),
  created_at timestamptz not null default now(),
  constraint uq_question_group_versions_group_version unique (group_id, version_no)
);

-- At most one active draft version may be open per stimulus group at any time.
create unique index uq_question_group_versions_one_draft
  on core.question_group_versions (group_id)
  where version_status = 'draft';

alter table core.question_group_versions enable row level security;
revoke all on table core.question_group_versions
  from public, anon, authenticated, service_role;

-- Link existing nullable group_version_id column to core.question_group_versions (id).
-- Default constraint name matches Supabase typegen convention:
-- question_versions_group_version_id_fkey.
alter table core.question_versions
  add constraint question_versions_group_version_id_fkey
  foreign key (group_version_id) references core.question_group_versions (id);

-- Partial index accelerates loading all questions attached to a shared stimulus version
-- without indexing ungrouped questions.
create index idx_question_versions_group_version_id
  on core.question_versions (group_version_id)
  where group_version_id is not null;
