alter table core.profiles
  add column avatar_path text,
  add column status text;

create table core.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table core.user_roles (
  user_id uuid not null references core.profiles (user_id),
  role_id uuid not null references core.roles (id),
  primary key (user_id, role_id)
);

create table core.student_settings (
  user_id uuid primary key references core.profiles (user_id),
  target_score numeric,
  exam_date date,
  daily_study_minutes integer,
  time_zone text
);

alter table core.roles enable row level security;
alter table core.user_roles enable row level security;
alter table core.student_settings enable row level security;

revoke all on table core.roles, core.user_roles, core.student_settings
  from public, anon, authenticated;

-- Reference data is also needed when production migrations run without local seed files.
insert into core.roles (name)
values ('Student'), ('Teacher'), ('Admin');
