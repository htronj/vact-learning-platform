-- T020.1: resource tables, their constraints and links to topics/lessons.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(34);

select has_table('core', 'resources', 'core.resources exists');
select has_table('core', 'lesson_resources', 'core.lesson_resources exists');
select has_table('core', 'topic_resources', 'core.topic_resources exists');
select col_is_pk('core', 'lesson_resources', array['lesson_id', 'resource_id'], 'lesson_resources has a composite key');
select col_is_pk('core', 'topic_resources', array['topic_id', 'resource_id'], 'topic_resources has a composite key');
select fk_ok('core', 'lesson_resources', 'lesson_id', 'core', 'lessons', 'id', 'lesson link references lessons');
select fk_ok('core', 'lesson_resources', 'resource_id', 'core', 'resources', 'id', 'lesson link references resources');
select fk_ok('core', 'topic_resources', 'topic_id', 'core', 'topics', 'id', 'topic link references topics');
select fk_ok('core', 'topic_resources', 'resource_id', 'core', 'resources', 'id', 'topic link references resources');
select fk_ok('core', 'resources', 'uploaded_by', 'core', 'profiles', 'user_id', 'uploader references profiles');

select ok(
  (select bool_and(relrowsecurity) from pg_catalog.pg_class
    where oid in ('core.resources'::regclass, 'core.lesson_resources'::regclass, 'core.topic_resources'::regclass)),
  'All resource tables use RLS'
);
select ok(
  not exists (
    select 1 from (values ('core.resources'), ('core.lesson_resources'), ('core.topic_resources')) as t(name),
      (values ('anon'), ('authenticated'), ('service_role')) as r(role),
      (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) as p(priv)
    where has_table_privilege(r.role, t.name, p.priv)
  ),
  'No client role has access yet (deny by default)'
);

-- A stored PDF, created as the sample teacher.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
insert into core.resources (id, title, resource_type, storage_path, file_type, file_size)
values ('00000000-0000-4000-8000-000000002001', 'Đề cương hình học', 'document',
  '6f2b1c3e-1a2b-4c3d-8e9f-0a1b2c3d4e5f.pdf', 'application/pdf', 120000);
select results_eq(
  $$select uploaded_by, status, visibility from core.resources
    where id = '00000000-0000-4000-8000-000000002001'$$,
  $$values ('00000000-0000-4000-8000-000000000003'::uuid, 'pending'::text, 'private'::text)$$,
  'A new resource is a private pending upload by the caller'
);

-- Linking to a topic and a lesson.
insert into core.topic_resources (topic_id, resource_id)
values ('00000000-0000-4000-8000-000000001702', '00000000-0000-4000-8000-000000002001');
insert into core.lesson_resources (lesson_id, resource_id)
values ('00000000-0000-4000-8000-000000001901', '00000000-0000-4000-8000-000000002001');
select results_eq(
  $$select t.name from core.topic_resources as tr join core.topics as t on t.id = tr.topic_id
    where tr.resource_id = '00000000-0000-4000-8000-000000002001'$$,
  $$select name from core.topics where id = '00000000-0000-4000-8000-000000001702'$$,
  'A resource is linked to a topic'
);
select throws_ok(
  $$insert into core.topic_resources (topic_id, resource_id)
    values ('00000000-0000-4000-8000-000000001702', '00000000-0000-4000-8000-000000002001')$$,
  '23505', null, 'The same link cannot be added twice'
);
select throws_ok(
  $$insert into core.topic_resources (topic_id, resource_id)
    values ('00000000-0000-4000-8000-0000000020ff', '00000000-0000-4000-8000-000000002001')$$,
  '23503', null, 'A link needs an existing topic'
);
select throws_ok(
  $$delete from core.resources where id = '00000000-0000-4000-8000-000000002001'$$,
  '23503', null, 'A linked resource cannot be deleted'
);

-- Location rules.
select throws_ok(
  $$insert into core.resources (title, resource_type, storage_path, external_url, file_type, file_size)
    values ('Both', 'document', 'a.pdf', 'https://example.test/a.pdf', 'application/pdf', 1)$$,
  '23514', null, 'A resource has exactly one location'
);
select throws_ok(
  $$insert into core.resources (title, resource_type, storage_path)
    values ('No details', 'document', 'b.pdf')$$,
  '23514', null, 'A stored file needs its type and size'
);
select throws_ok(
  $$insert into core.resources (title, resource_type, external_url)
    values ('Plain http', 'link', 'http://example.test')$$,
  '23514', null, 'External links must use https'
);
select throws_ok(
  $$insert into core.resources (title, resource_type, storage_path, file_type, file_size)
    values ('Traversal', 'document', 'a/../b.pdf', 'application/pdf', 1)$$,
  '23514', null, 'Object keys cannot climb out of their folder'
);
select throws_ok(
  $$insert into core.resources (title, resource_type, storage_path, file_type, file_size)
    values ('Link stored', 'link', 'c.pdf', 'application/pdf', 1)$$,
  '23514', null, 'A link resource is always external'
);
select throws_ok(
  $$update core.resources set status = 'live' where id = '00000000-0000-4000-8000-000000002001'$$,
  '23514', null, 'Status follows the storage flow values'
);
select throws_ok(
  $$update core.resources set storage_path = 'other.pdf' where id = '00000000-0000-4000-8000-000000002001'$$,
  '42501', null, 'The stored object of a resource cannot be swapped'
);

select throws_ok(
  $$update core.resources set uploaded_by = '00000000-0000-4000-8000-000000000001'
    where id = '00000000-0000-4000-8000-000000002001'$$,
  '42501', null, 'The uploader cannot change'
);
select throws_ok(
  $$insert into core.resources (title, resource_type, storage_path, file_type, file_size)
    values ('Too big', 'document', 'big.pdf', 'application/pdf', 52428801)$$,
  '23514', null, 'Stored files are at most 50 MB'
);
select throws_ok(
  $$insert into core.resources (title, resource_type, storage_path, file_type, file_size)
    values ('Empty', 'document', 'empty.pdf', 'application/pdf', 0)$$,
  '23514', null, 'Stored files are not empty'
);
select throws_ok(
  $$insert into core.resources (title, resource_type, external_url, visibility)
    values ('Bad visibility', 'link', 'https://example.test', 'everyone')$$,
  '23514', null, 'Visibility is private or learners'
);
select throws_ok(
  $$insert into core.resources (title, resource_type, external_url)
    values ('No host', 'link', 'https:///x')$$,
  '23514', null, 'External links need a host'
);
select throws_ok(
  $$insert into core.resources (title, resource_type, external_url)
    values ('Remote image', 'image', 'https://example.test/a.png')$$,
  '23514', null, 'Images are stored, never remote'
);

-- A valid external link, which cannot be pointed elsewhere later.
insert into core.resources (id, title, resource_type, external_url, visibility)
values ('00000000-0000-4000-8000-000000002002', 'Đề thi mẫu (Drive)', 'document',
  'https://drive.example.test/file/d/abc/view', 'learners');
select is(
  (select external_url from core.resources where id = '00000000-0000-4000-8000-000000002002'),
  'https://drive.example.test/file/d/abc/view',
  'An https link is accepted'
);
select throws_ok(
  $$update core.resources set external_url = 'https://other.example.test'
    where id = '00000000-0000-4000-8000-000000002002'$$,
  '42501', null, 'The link of a resource cannot be swapped'
);

-- Deleting a draft lesson or a topic drops only its links.
insert into core.topics (id, subject_id, name)
select '00000000-0000-4000-8000-000000002010', s.id, 'Disposable topic'
from core.subjects as s where s.code = 'math';
insert into core.topic_resources (topic_id, resource_id)
values ('00000000-0000-4000-8000-000000002010', '00000000-0000-4000-8000-000000002002');
delete from core.topics where id = '00000000-0000-4000-8000-000000002010';
delete from core.lessons where id = '00000000-0000-4000-8000-000000001901';
select is_empty(
  $$select 1 from core.lesson_resources where lesson_id = '00000000-0000-4000-8000-000000001901'
    union all
    select 1 from core.topic_resources where topic_id = '00000000-0000-4000-8000-000000002010'$$,
  'Links go with a deleted lesson or topic'
);
select is(
  (select count(*)::int from core.resources
    where id in ('00000000-0000-4000-8000-000000002001', '00000000-0000-4000-8000-000000002002')),
  2, 'The resources themselves remain'
);

select * from finish();
rollback;
