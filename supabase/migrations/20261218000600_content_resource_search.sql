-- T020.5: search learner-visible resource metadata with the caller's rights.
create extension if not exists unaccent with schema extensions;

-- The extension's dictionary is fixed for both indexing and querying.
create function private.search_text(text)
returns text
language sql
immutable
set search_path = ''
return lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce($1, '')));

revoke all on function private.search_text(text) from public, anon, authenticated, service_role;
grant execute on function private.search_text(text) to authenticated;

alter table core.resources add column search_document tsvector generated always as (
  to_tsvector('pg_catalog.simple'::regconfig, private.search_text(title || ' ' || coalesce(description, '')))
) stored;

create index idx_resources_search_document on core.resources using gin (search_document);
grant select (search_document) on core.resources to authenticated;

-- Resource and link policies would recurse if each read the other directly.
-- This role can inspect links only. Topic visibility is supplied by api.topics
-- evaluated as the caller, so the helper cannot widen topic permissions.
create role content_resource_topic_reader nologin noinherit;
grant usage on schema core, private to content_resource_topic_reader;
grant select (resource_id, topic_id) on core.topic_resources to content_resource_topic_reader;

create policy topic_resources_check_visibility on core.topic_resources
  for select to content_resource_topic_reader using (true);

create function private.resource_topics_allow_read(p_resource_id uuid, p_visible_topics uuid[])
returns boolean
language sql
stable
security definer
set search_path = ''
return (select auth.uid()) is not null and (
  select coalesce(bool_or(tr.topic_id = any(p_visible_topics)), true)
  from core.topic_resources as tr
  where tr.resource_id = p_resource_id
);

revoke all on function private.resource_topics_allow_read(uuid, uuid[])
  from public, anon, authenticated, service_role;
grant execute on function private.resource_topics_allow_read(uuid, uuid[]) to authenticated;

grant content_resource_topic_reader to current_user with set true;
grant create on schema private to content_resource_topic_reader;
alter function private.resource_topics_allow_read(uuid, uuid[]) owner to content_resource_topic_reader;
revoke create on schema private from content_resource_topic_reader;
revoke set option for content_resource_topic_reader from current_user;

create policy resources_read_published on core.resources
  for select to authenticated
  using (
    status = 'published' and visibility = 'learners'
    and private.resource_topics_allow_read(id, (select array(select t.id from api.topics as t)))
  );

grant select (topic_id, resource_id) on core.topic_resources to authenticated;
create policy topic_resources_read_with_resource on core.topic_resources
  for select to authenticated
  using (exists (select 1 from core.resources as r where r.id = resource_id));

create function api.search_resources(
  p_q text default null,
  p_subject_id uuid default null,
  p_topic_id uuid default null,
  p_type text default null,
  p_sort text default null,
  p_page int default 1,
  p_page_size int default 20
)
returns table (
  id uuid,
  title text,
  description text,
  resource_type text,
  file_type text,
  file_size bigint,
  created_at timestamptz,
  total_count bigint
)
language sql
stable
security invoker
set search_path = ''
begin atomic
  with input as (
    select nullif(btrim(p_q), '') as q
    where p_page >= 1 and p_page_size between 1 and 50
      and (p_type is null or p_type in ('document', 'image', 'video', 'link'))
      and (p_sort is null or p_sort in ('newest', 'title', 'relevance'))
      and char_length(coalesce(btrim(p_q), '')) <= 200
  ), search as (
    select plainto_tsquery('pg_catalog.simple'::regconfig, private.search_text(q)) as query,
      q is null as list_all,
      coalesce(p_sort, case when q is null then 'newest' else 'relevance' end) as sort_by
    from input
  )
  select r.id, r.title, r.description, r.resource_type, r.file_type, r.file_size, r.created_at,
    count(*) over () as total_count
  from core.resources as r
  cross join search as s
  -- The library also excludes managerial rows for Teacher and Admin callers.
  where r.status = 'published' and r.visibility = 'learners'
    and private.resource_topics_allow_read(r.id, (select array(select t.id from api.topics as t)))
    and (s.list_all or r.search_document @@ s.query)
    and (p_type is null or r.resource_type = p_type)
    and (
      (p_subject_id is null and p_topic_id is null)
      or exists (
        select 1
        from core.topic_resources as tr
        join api.topics as t on t.id = tr.topic_id
        where tr.resource_id = r.id
          and (p_subject_id is null or t.subject_id = p_subject_id)
          and (p_topic_id is null or t.id = p_topic_id)
      )
    )
  order by case when s.sort_by = 'relevance' and not s.list_all then ts_rank(r.search_document, s.query) end desc,
    case when s.sort_by = 'title' then r.title end,
    case when s.sort_by in ('newest', 'relevance') then r.created_at end desc,
    r.id
  limit case when p_page_size between 1 and 50 then p_page_size else 0 end
  offset (greatest(p_page, 1)::bigint - 1) * greatest(0, least(p_page_size, 50));
end;

revoke all on function api.search_resources(text, uuid, uuid, text, text, int, int)
  from public, anon, authenticated, service_role;
grant execute on function api.search_resources(text, uuid, uuid, text, text, int, int)
  to authenticated;
