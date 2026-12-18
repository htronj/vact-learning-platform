-- T020.1: learning resources per Word §30 (resources, lesson_resources,
-- topic_resources) with the storage rules of §55. Decisions recorded in
-- docs/decisions.md (T020) where the design left values open (T004.4):
--   * A resource is either a stored file (storage_path, an object key the
--     server generates, with file_type and file_size) or an external link
--     (external_url, https only, e.g. a shared Google Drive PDF or a licensed
--     video). Exactly one of the two. The object key stays the same for
--     the life of the resource; its bucket follows the status (pending and
--     rejected files sit in temporary-uploads, checked ones in documents).
--   * resource_type: document, image, video, link. A link is external;
--     documents and videos may be stored or external.
--   * status follows the §55 flow: pending (uploaded, not yet checked),
--     ready (checked), published (learners may read), rejected (failed the
--     check), archived (withdrawn; kept for links and history).
--   * visibility: 'private' (managers only) or 'learners' (every signed-in
--     learner once published). Class-scoped sharing can widen this later.
--   * uploaded_by references profiles, like lessons.created_by; no cascade.
-- Deny by default: access arrives with the bucket, upload and library
-- subtasks (T020.2–T020.7).
create table core.resources (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> '' and char_length(title) <= 200),
  description text check (char_length(description) <= 2000),
  resource_type text not null
    check (resource_type in ('document', 'image', 'video', 'link')),
  -- Object key inside a private bucket: relative, no traversal, no control
  -- characters. The server generates it (T020.3).
  storage_path text unique check (
    storage_path ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$'
    and char_length(storage_path) <= 512
    and storage_path !~ '(^|/)\.\.?(/|$)'
    and storage_path !~ '//'
    and storage_path !~ '/$'
  ),
  external_url text check (
    external_url ~ '^https://[^/[:space:][:cntrl:]]+(/[^[:space:][:cntrl:]]*)?$'
    and char_length(external_url) <= 2048
  ),
  file_type text check (
    file_type ~ '^[a-z0-9.+-]+/[a-z0-9.+-]+$' and char_length(file_type) <= 127
  ),
  -- 50 MB: the Supabase Free per-file limit; larger PDFs go as Drive links.
  file_size bigint check (file_size > 0 and file_size <= 52428800),
  uploaded_by uuid not null default auth.uid() references core.profiles (user_id),
  visibility text not null default 'private'
    check (visibility in ('private', 'learners')),
  status text not null default 'pending'
    check (status in ('pending', 'ready', 'published', 'rejected', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resources_one_location
    check (num_nonnulls(storage_path, external_url) = 1),
  -- A stored file carries its checked type and size; a link carries neither.
  constraint resources_file_details
    check ((storage_path is null) = (file_type is null)
      and (storage_path is null) = (file_size is null)),
  -- A 'link' is always external; documents and videos may be either.
  constraint resources_link_external
    check (resource_type <> 'link' or external_url is not null),
  -- Remote images would reveal learners' IPs (see T019); images are stored.
  constraint resources_image_stored
    check (resource_type <> 'image' or storage_path is not null)
);

create index idx_resources_uploaded_by on core.resources (uploaded_by);
create index idx_resources_status on core.resources (status, created_at desc);

-- Links are plain associations: they go with the lesson or topic, but a
-- linked resource cannot be deleted (archive it instead, §28).
create table core.lesson_resources (
  lesson_id uuid not null references core.lessons (id) on delete cascade,
  resource_id uuid not null references core.resources (id),
  primary key (lesson_id, resource_id)
);
create index idx_lesson_resources_resource on core.lesson_resources (resource_id);

create table core.topic_resources (
  topic_id uuid not null references core.topics (id) on delete cascade,
  resource_id uuid not null references core.resources (id),
  primary key (topic_id, resource_id)
);
create index idx_topic_resources_resource on core.topic_resources (resource_id);

-- Same rules as lessons: a signed-in caller is the uploader, timestamps come
-- from the database, and the uploader and location are fixed once set.
create function private.touch_resource()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.uploaded_by := coalesce(auth.uid(), new.uploaded_by);
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  if new.uploaded_by is distinct from old.uploaded_by then
    raise exception 'resource uploader cannot change' using errcode = '42501';
  end if;
  if new.storage_path is distinct from old.storage_path
     or new.external_url is distinct from old.external_url then
    raise exception 'resource location cannot change' using errcode = '42501';
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_resource() from public, anon, authenticated, service_role;

create trigger resources_touch
  before insert or update on core.resources
  for each row execute function private.touch_resource();

alter table core.resources enable row level security;
alter table core.lesson_resources enable row level security;
alter table core.topic_resources enable row level security;
revoke all on table core.resources, core.lesson_resources, core.topic_resources
  from public, anon, authenticated, service_role;
