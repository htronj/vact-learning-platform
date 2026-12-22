-- T078.1: each edge runs from prerequisite_topic_id to topic_id.
create table core.topic_prerequisites (
  topic_id uuid not null references core.topics (id),
  prerequisite_topic_id uuid not null references core.topics (id),
  primary key (topic_id, prerequisite_topic_id),
  constraint topic_prerequisites_no_self_reference
    check (topic_id <> prerequisite_topic_id)
);

create index idx_topic_prerequisites_prerequisite on core.topic_prerequisites (prerequisite_topic_id);

alter table core.topic_prerequisites enable row level security;
revoke all on table core.topic_prerequisites from public, anon, authenticated, service_role;
