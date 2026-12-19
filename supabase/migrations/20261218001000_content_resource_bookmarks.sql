-- T020.6: keep library bookmarks scoped to the signed-in user.
create table core.resource_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  resource_id uuid not null references core.resources(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, resource_id)
);

create index idx_resource_bookmarks_resource on core.resource_bookmarks (resource_id);
alter table core.resource_bookmarks enable row level security;
revoke all on table core.resource_bookmarks from public, anon, authenticated, service_role;
grant select, delete on core.resource_bookmarks to authenticated;
grant insert (user_id, resource_id) on core.resource_bookmarks to authenticated;

create policy resource_bookmarks_read_own on core.resource_bookmarks
  for select to authenticated using (user_id = (select auth.uid()));
create policy resource_bookmarks_insert_own on core.resource_bookmarks
  for insert to authenticated with check (
    user_id = (select auth.uid())
    -- Only what the library lists can be saved, for every role.
    and exists (
      select 1 from core.resources as r
      where r.id = resource_id and r.status = 'published' and r.visibility = 'learners'
      -- Same rule as the library: no topic, or at least one visible topic.
      and (
        not exists (select 1 from core.topic_resources as tr where tr.resource_id = r.id)
        or exists (
          select 1 from core.topic_resources as tr
          join api.topics as t on t.id = tr.topic_id
          where tr.resource_id = r.id
        )
      )
    )
  );
create policy resource_bookmarks_delete_own on core.resource_bookmarks
  for delete to authenticated using (user_id = (select auth.uid()));

create function api.set_resource_bookmark(p_resource_id uuid, p_saved boolean)
returns void
language plpgsql
strict
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  if p_saved then
    if not exists (
      select 1 from core.resources as r
      where r.id = p_resource_id and r.status = 'published' and r.visibility = 'learners'
      -- Same rule as the library: no topic, or at least one visible topic.
      and (
        not exists (select 1 from core.topic_resources as tr where tr.resource_id = r.id)
        or exists (
          select 1 from core.topic_resources as tr
          join api.topics as t on t.id = tr.topic_id
          where tr.resource_id = r.id
        )
      )
    ) then
      raise no_data_found using message = 'Resource not found';
    end if;
    insert into core.resource_bookmarks (user_id, resource_id)
    values (caller_id, p_resource_id)
    on conflict (user_id, resource_id) do nothing;
  else
    -- Removing stays possible after a saved resource is hidden again.
    delete from core.resource_bookmarks
    where user_id = caller_id and resource_id = p_resource_id;
  end if;
end;
$$;

revoke all on function api.set_resource_bookmark(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function api.set_resource_bookmark(uuid, boolean) to authenticated;

drop function api.search_resources(text, uuid, uuid, text, text, int, int);

create function api.search_resources(
  p_q text default null,
  p_subject_id uuid default null,
  p_topic_id uuid default null,
  p_type text default null,
  p_sort text default null,
  p_page int default 1,
  p_page_size int default 20,
  p_saved_only boolean default false
)
returns table (
  id uuid,
  title text,
  description text,
  resource_type text,
  file_type text,
  file_size bigint,
  created_at timestamptz,
  total_count bigint,
  bookmarked boolean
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
    count(*) over () as total_count,
    b.resource_id is not null as bookmarked
  from core.resources as r
  cross join search as s
  left join core.resource_bookmarks as b
    on b.resource_id = r.id and b.user_id = (select auth.uid())
  -- The library also excludes managerial rows for Teacher and Admin callers.
  where r.status = 'published' and r.visibility = 'learners'
    and private.resource_topics_allow_read(r.id, (select array(select t.id from api.topics as t)))
    and (not p_saved_only or b.resource_id is not null)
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

revoke all on function api.search_resources(text, uuid, uuid, text, text, int, int, boolean)
  from public, anon, authenticated, service_role;
grant execute on function api.search_resources(text, uuid, uuid, text, text, int, int, boolean)
  to authenticated;
