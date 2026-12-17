-- T019.1: lessons per Word §30 (id, topic_id, title, content, lesson_type,
-- sort_order, status). Owner decision 2026-12-17 (option 2a): lessons also
-- record their author and UTC timestamps, so a Teacher can be limited to
-- the lessons they created while an Admin manages all of them. Lessons start as drafts and become visible to learners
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
  status text not null default 'draft' check (status in ('draft', 'published')),
  -- Defaults to the caller; no cascade so authored content is never dropped
  -- with a profile.
  created_by uuid not null default auth.uid() references core.profiles (user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_lessons_topic_order on core.lessons (topic_id, sort_order, id);
create index idx_lessons_created_by on core.lessons (created_by);

-- A signed-in caller is always the author of what they insert, timestamps
-- come from the database, and authorship is fixed once set. Without a JWT
-- (seed, maintenance) the supplied author is kept and must still exist.
create function private.touch_lesson()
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
    raise exception 'lesson author cannot change' using errcode = '42501';
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_lesson() from public, anon, authenticated, service_role;

create trigger lessons_touch
  before insert or update on core.lessons
  for each row execute function private.touch_lesson();

-- Deny by default: no policy and no grant until the authoring and read
-- subtasks add them.
alter table core.lessons enable row level security;
revoke all on table core.lessons from public, anon, authenticated, service_role;
