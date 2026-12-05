create schema private;
create schema api;
create schema core;

revoke all on schema private from public, anon, authenticated;
revoke all on schema api from public, anon, authenticated;
revoke all on schema core from public, anon, authenticated;

create table core.profiles (
  user_id uuid primary key references auth.users (id),
  full_name text,
  created_at timestamptz not null default now()
);

alter table core.profiles enable row level security;
revoke all on table core.profiles from public, anon, authenticated;
