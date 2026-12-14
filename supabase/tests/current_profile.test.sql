begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(7);

select ok(
  not has_function_privilege('anon', 'api.get_current_profile()', 'EXECUTE')
  and has_function_privilege('authenticated', 'api.get_current_profile()', 'EXECUTE'),
  'Only authenticated callers receive the profile grant'
);


insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-0000000000d1', 'authenticated', 'authenticated', 'profile-student@example.test'),
  ('00000000-0000-4000-8000-0000000000d2', 'authenticated', 'authenticated', 'profile-staff@example.test');

update core.profiles set full_name = 'Học sinh thử'
where user_id = '00000000-0000-4000-8000-0000000000d1';

insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-0000000000d2', id from core.roles
where name in ('Teacher', 'Admin');

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-0000000000d1"}';
select results_eq(
  'select user_id, full_name, roles from api.get_current_profile()',
  $$values ('00000000-0000-4000-8000-0000000000d1'::uuid, 'Học sinh thử'::text, array['Student']::text[])$$,
  'Student reads their own profile and role'
);
select is(
  (select count(*) from api.get_current_profile() where user_id <> '00000000-0000-4000-8000-0000000000d1'),
  0::bigint,
  'Student cannot read another profile'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-0000000000d2"}';
select is(
  (select roles from api.get_current_profile()),
  array['Student', 'Teacher', 'Admin']::text[],
  'Multi-role account receives every own role in stable order'
);
select is(
  (select full_name from api.get_current_profile()),
  null::text,
  'Missing name stays null'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-0000000000d3"}';
select is_empty('select * from api.get_current_profile()', 'Caller without a profile gets no row');
set local request.jwt.claims = '{"role":"authenticated"}';
select is_empty('select * from api.get_current_profile()', 'Missing subject has no profile');
reset role;

select * from finish();
rollback;
