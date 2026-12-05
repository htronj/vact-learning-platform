create table core.preview_examples (
  id integer primary key check (id > 0),
  title text not null
);

alter table core.preview_examples enable row level security;
revoke all on table core.preview_examples from public, anon, authenticated;

-- Expose only synthetic preview data while keeping the underlying table private to the database.
create view api.preview_examples with (security_barrier = true) as
  select id, title from core.preview_examples;

revoke all on table api.preview_examples from public, anon, authenticated;
grant usage on schema api to anon, authenticated;
grant select on table api.preview_examples to anon, authenticated;
