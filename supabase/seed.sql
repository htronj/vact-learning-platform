-- Seed data for local development and testing (non-production mock data only).
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'vact-student-one@example.test'),
  ('00000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'vact-student-two@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000000001', 'Sample Student One'),
  ('00000000-0000-4000-8000-000000000002', 'Sample Student Two')
on conflict (user_id) do update set full_name = excluded.full_name;
