-- T019.1: lessons per Word §30 (id, topic_id, title, content, lesson_type,
-- sort_order, status). Lessons start as drafts and become visible to learners
-- only once published; read and authoring access arrive with T019.2/T019.3.
-- lesson_type stays open text until its domain is confirmed (T004.4).
create table core.lessons (
  id uuid primary key default gen_random_uuid(),
  -- No cascade: deleting a topic must not silently drop its lessons.
  topic_id uuid not null references core.topics (id),
  title text not null check (btrim(title) <> ''),
  content text,
  lesson_type text check (btrim(lesson_type) <> ''),
  sort_order integer not null default 1 check (sort_order > 0),
  status text not null default 'draft' check (status in ('draft', 'published'))
);

create index idx_lessons_topic_order on core.lessons (topic_id, sort_order, id);

-- Deny by default: no policy and no grant until the authoring and read
-- subtasks add them.
alter table core.lessons enable row level security;
revoke all on table core.lessons from public, anon, authenticated, service_role;
