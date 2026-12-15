begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);

select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'core' and c.relname = 'subjects'
  ),
  'RLS is enabled on core.subjects'
);

select ok(
  not has_table_privilege('anon', 'core.subjects', 'SELECT')
  and not has_table_privilege('anon', 'api.subjects', 'SELECT')
  and has_table_privilege('authenticated', 'api.subjects', 'SELECT')
  and not has_table_privilege('authenticated', 'core.subjects', 'INSERT')
  and not has_table_privilege('authenticated', 'api.subjects', 'INSERT'),
  'Subjects grants follow least privilege on core and api'
);

insert into core.subjects (name, code, sort_order)
values ('Phần kiểm thử hợp lệ', 'test_valid_subject', 99);

select is(
  (select name from core.subjects where code = 'test_valid_subject'),
  'Phần kiểm thử hợp lệ',
  'Valid subject row is inserted'
);

select throws_ok(
  $$insert into core.subjects (name, code, sort_order)
    values ('Phần trùng mã', 'test_valid_subject', 100)$$,
  '23505',
  null,
  'Duplicate subject code is rejected'
);

delete from core.subjects where code = 'test_valid_subject';

select results_eq(
  'select code, name, sort_order from core.subjects order by sort_order asc, id asc',
  $$values
    ('vi'::text, 'Tiếng Việt'::text, 1),
    ('en'::text, 'Tiếng Anh'::text, 2),
    ('math'::text, 'Toán học'::text, 3),
    ('sci'::text, 'Tư duy khoa học'::text, 4)$$,
  'Migrations provide the exact four V-ACT subjects in display order'
);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-0000000000e1', 'authenticated', 'authenticated', 'subjects-student@example.test'),
  ('00000000-0000-4000-8000-0000000000e2', 'authenticated', 'authenticated', 'subjects-norole@example.test');

delete from core.user_roles
where user_id = '00000000-0000-4000-8000-0000000000e2';

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-0000000000e1"}';

select results_eq(
  'select code, name, sort_order from api.subjects order by sort_order asc, id asc',
  $$values
    ('vi'::text, 'Tiếng Việt'::text, 1),
    ('en'::text, 'Tiếng Anh'::text, 2),
    ('math'::text, 'Toán học'::text, 3),
    ('sci'::text, 'Tư duy khoa học'::text, 4)$$,
  'Authenticated Student reads the four subjects in sort_order through api.subjects'
);

select throws_ok(
  $$insert into core.subjects (name, code, sort_order) values ('Trái phép', 'unauthorized', 5)$$,
  '42501',
  null,
  'Authenticated caller cannot insert into core.subjects'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-0000000000e2"}';
select is_empty(
  'select id from api.subjects',
  'Account without an active role cannot read subjects'
);

reset role;
set local role anon;
select throws_ok(
  $$select id from api.subjects$$,
  '42501',
  null,
  'Anonymous caller cannot read api.subjects'
);
reset role;

select * from finish();
rollback;
