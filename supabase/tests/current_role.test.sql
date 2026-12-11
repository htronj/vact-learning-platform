begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(5);

select ok(
  not has_function_privilege('anon', 'api.has_current_role(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'api.has_current_role(text)', 'EXECUTE'),
  'Only authenticated callers receive the role-check grant'
);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-0000000000c1', 'authenticated', 'authenticated', 'role-student@example.test'),
  ('00000000-0000-4000-8000-0000000000c2', 'authenticated', 'authenticated', 'role-admin@example.test');

insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-0000000000c2', id from core.roles where name = 'Admin';

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-0000000000c1"}';
select is(api.has_current_role('Student'), true, 'Student can check their own assignment');
select is(api.has_current_role('Admin'), false, 'Student cannot inherit another user assignment');
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-0000000000c2"}';
select is(api.has_current_role('Admin'), true, 'Admin can check their own assignment');
set local request.jwt.claims = '{"role":"authenticated"}';
select is(api.has_current_role('Admin'), false, 'Missing subject has no role');
reset role;

select * from finish();
rollback;
