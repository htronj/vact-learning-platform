begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, pg_catalog;
select plan(12);

insert into auth.users (id, aud, role, email, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated',
   'identity-a@example.test', '{"role":"Admin"}'),
  ('00000000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated',
   'identity-b@example.test', '{}');

select is(
  (select count(*) from core.profiles join core.student_settings using (user_id)
   where user_id in ('00000000-0000-4000-8000-0000000000a1',
                     '00000000-0000-4000-8000-0000000000b1')),
  2::bigint, 'Signup creates a profile and settings per user'
);
select is(
  (select array_agg(r.name order by r.name)
   from core.user_roles ur join core.roles r on r.id = ur.role_id
   where ur.user_id = '00000000-0000-4000-8000-0000000000a1'),
  array['Student'], 'Signup assigns Student regardless of provided metadata'
);
select is(
  (select count(*) from pg_catalog.pg_class c join pg_catalog.pg_namespace n
   on n.oid = c.relnamespace where n.nspname = 'core' and c.relrowsecurity
   and c.relname in ('profiles', 'roles', 'user_roles', 'student_settings')),
  4::bigint, 'RLS is on for all Identity tables'
);
select ok(
  not has_function_privilege('anon', 'private.has_role(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'private.has_role(text)', 'EXECUTE')
  and not has_schema_privilege('authenticated', 'private', 'USAGE')
  and not has_function_privilege('authenticated', 'private.provision_identity()', 'EXECUTE'),
  'Function ACL grants only the execution needed by the policy'
);

do $$
begin
  perform set_config(
    'test.identity_admin_role',
    (select id::text from core.roles where name = 'Admin'),
    true
  );
end;
$$;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-0000000000a1"}';

select is((select count(*) from core.profiles), 1::bigint, 'A reads only their own profile');
update core.profiles set full_name = 'Own edit'
where user_id = '00000000-0000-4000-8000-0000000000a1';
select is((select full_name from core.profiles), 'Own edit', 'A edits their own profile through the role policy');

update core.profiles set full_name = 'Unauthorized edit'
where user_id = '00000000-0000-4000-8000-0000000000b1';
select throws_ok(
  $$insert into core.user_roles values
    ('00000000-0000-4000-8000-0000000000a1', current_setting('test.identity_admin_role')::uuid)$$,
  '42501', null, 'A cannot insert a role assignment'
);
select throws_ok(
  $$update core.profiles set status = 'active'$$,
  '42501', null, 'A cannot change administrative profile status'
);
select throws_ok(
  $$select id from core.roles$$, '42501', null, 'Role catalog is not readable by authenticated users'
);
select throws_ok(
  $$select role_id from core.user_roles$$, '42501', null, 'Role assignments are not readable by authenticated users'
);

reset role;
select is(
  (select full_name from core.profiles where user_id = '00000000-0000-4000-8000-0000000000b1'),
  null::text, 'A cannot update B profile'
);
set local role anon;
select throws_ok(
  $$select user_id from core.profiles$$, '42501', null, 'Anonymous callers cannot read profiles'
);
reset role;

select * from finish();
rollback;
