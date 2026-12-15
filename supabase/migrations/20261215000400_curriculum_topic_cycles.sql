create role curriculum_topic_tree_checker nologin noinherit;

create table private.topic_tree_locks (
  subject_id uuid primary key references core.subjects (id) on delete cascade
);

revoke all on table private.topic_tree_locks from public, anon, authenticated, service_role;
grant usage on schema core, private to curriculum_topic_tree_checker;
grant select (id, subject_id, parent_id) on core.topics to curriculum_topic_tree_checker;
grant select (subject_id), insert (subject_id), update (subject_id)
  on private.topic_tree_locks to curriculum_topic_tree_checker;

create policy topics_tree_check_read on core.topics
  for select to curriculum_topic_tree_checker using (true);

create function private.check_topic_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Write the lock row so a transaction with an older snapshot must retry.
  -- At READ COMMITTED the subsequent recursive query sees the committed tree.
  insert into private.topic_tree_locks (subject_id) values (new.subject_id)
  on conflict (subject_id) do update set subject_id = excluded.subject_id;

  if exists (
    with recursive ancestors(id, parent_id) as (
      select t.id, t.parent_id from core.topics as t
      where t.subject_id = new.subject_id and t.id = new.parent_id
      union
      select t.id, t.parent_id from core.topics as t
      join ancestors as a on a.parent_id = t.id
      where t.subject_id = new.subject_id
    )
    select 1 from ancestors where id = new.id
  ) then
    raise check_violation using message = 'TOPIC_CYCLE', constraint = 'topics_no_cycle';
  end if;

  return null;
end;
$$;

revoke all on function private.check_topic_cycle() from public, anon, authenticated, service_role;

create trigger topics_no_cycle
  after insert or update of id, subject_id, parent_id on core.topics
  for each row when (new.parent_id is not null)
  execute function private.check_topic_cycle();

-- With the same-subject foreign key in place, every acyclic topic has a root.
-- Validate existing topics while the trigger creation still holds its table lock.
do $$
begin
  if exists (
    with recursive rooted(id, subject_id) as (
      select id, subject_id from core.topics where parent_id is null
      union all
      select t.id, t.subject_id from core.topics as t
      join rooted as r on r.id = t.parent_id and r.subject_id = t.subject_id
    )
    select 1 from core.topics as t where not exists (
      select 1 from rooted as r where r.id = t.id
    )
  ) then
    raise check_violation using message = 'TOPIC_CYCLE', constraint = 'topics_no_cycle';
  end if;
end;
$$;

grant curriculum_topic_tree_checker to current_user with set true;
grant create on schema private to curriculum_topic_tree_checker;
alter function private.check_topic_cycle() owner to curriculum_topic_tree_checker;
revoke create on schema private from curriculum_topic_tree_checker;
revoke set option for curriculum_topic_tree_checker from current_user;
