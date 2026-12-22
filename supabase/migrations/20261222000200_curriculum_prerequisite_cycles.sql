create role curriculum_prerequisite_checker nologin noinherit;

create table private.topic_prerequisite_graph_lock (
  singleton boolean primary key check (singleton)
);

insert into private.topic_prerequisite_graph_lock (singleton) values (true);
revoke all on table private.topic_prerequisite_graph_lock from public, anon, authenticated, service_role;
grant usage on schema core, private to curriculum_prerequisite_checker;
grant select (topic_id, prerequisite_topic_id) on core.topic_prerequisites to curriculum_prerequisite_checker;
grant select (singleton), update (singleton) on private.topic_prerequisite_graph_lock to curriculum_prerequisite_checker;

create policy topic_prerequisites_cycle_check_read on core.topic_prerequisites
  for select to curriculum_prerequisite_checker using (true);

create function private.check_topic_prerequisite_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The graph can span subjects. Write the shared row so stale snapshots retry.
  -- At READ COMMITTED the next query sees edges committed by the previous writer.
  update private.topic_prerequisite_graph_lock set singleton = true where singleton;

  if exists (
    with recursive reachable(topic_id) as (
      select new.topic_id
      union
      select edge.topic_id
      from core.topic_prerequisites as edge
      join reachable on reachable.topic_id = edge.prerequisite_topic_id
    )
    select 1 from reachable where topic_id = new.prerequisite_topic_id
  ) then
    raise check_violation using message = 'TOPIC_PREREQUISITE_CYCLE', constraint = 'topic_prerequisites_no_cycle';
  end if;

  return null;
end;
$$;

revoke all on function private.check_topic_prerequisite_cycle() from public, anon, authenticated, service_role;

create trigger topic_prerequisites_no_cycle
  after insert or update of topic_id, prerequisite_topic_id on core.topic_prerequisites
  for each row execute function private.check_topic_prerequisite_cycle();

-- Validate pre-existing edges while the trigger creation still holds its table lock.
do $$
begin
  if exists (
    with recursive reachable(source_id, target_id) as (
      select prerequisite_topic_id, topic_id from core.topic_prerequisites
      union
      select reachable.source_id, edge.topic_id
      from core.topic_prerequisites as edge
      join reachable on reachable.target_id = edge.prerequisite_topic_id
    )
    select 1 from reachable where source_id = target_id
  ) then
    raise check_violation using message = 'TOPIC_PREREQUISITE_CYCLE', constraint = 'topic_prerequisites_no_cycle';
  end if;
end;
$$;

grant curriculum_prerequisite_checker to current_user with set true;
grant create on schema private to curriculum_prerequisite_checker;
alter function private.check_topic_prerequisite_cycle() owner to curriculum_prerequisite_checker;
revoke create on schema private from curriculum_prerequisite_checker;
revoke set option for curriculum_prerequisite_checker from current_user;
