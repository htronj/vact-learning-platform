-- T026.4: Tag taxonomy (`core.tags`) and versioned question-tag mapping
-- (`core.question_tags`) per Word §31, §39. Supports filtering questions by
-- difficulty (existing CHECK on core.question_versions.difficulty) and tag.
-- All tables stay in `core` (outside Data API exposure) with RLS enabled,
-- least-privilege grants, and published/archived immutability.

create table core.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '' and char_length(btrim(name)) <= 64),
  created_at timestamptz not null default now()
);

-- Prevent case-insensitive duplicate tag names (e.g. 'Logarit' vs 'logarit').
create unique index uq_tags_name_lower
  on core.tags (lower(btrim(name)));

alter table core.tags enable row level security;
revoke all on table core.tags from public, anon, authenticated, service_role;

create table core.question_tags (
  -- No cascade: historical tag associations for published versions must never drop silently.
  question_version_id uuid not null references core.question_versions (id),
  tag_id uuid not null references core.tags (id),
  constraint question_tags_pkey primary key (question_version_id, tag_id)
);

-- Reverse lookup index for filtering questions by tag; composite PK covers question_version_id.
create index idx_question_tags_tag on core.question_tags (tag_id);

-- Reuse T024.2 immutability guard so tags on published/archived versions cannot change.
create trigger question_tags_immutable_published
  before insert or update or delete on core.question_tags
  for each row execute function private.prevent_published_option_or_key_mutation();

alter table core.question_tags enable row level security;
revoke all on table core.question_tags from public, anon, authenticated, service_role;
