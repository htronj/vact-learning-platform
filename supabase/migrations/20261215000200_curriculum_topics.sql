create table core.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references core.subjects (id),
  parent_id uuid,
  name text not null check (btrim(name) <> ''),
  description text,
  sort_order integer not null default 1 check (sort_order > 0),
  status text check (btrim(status) <> ''),
  constraint topics_parent_fkey foreign key (parent_id) references core.topics (id)
);

create index idx_topics_subject on core.topics (subject_id);

alter table core.topics enable row level security;
revoke all on table core.topics from public, anon, authenticated, service_role;
