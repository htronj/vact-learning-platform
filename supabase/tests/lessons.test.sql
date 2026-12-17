begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(23);

select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'core.lessons'::regclass),
  'Lessons use RLS'
);
select ok(
  not has_table_privilege('anon', 'core.lessons', 'SELECT')
    and not has_column_privilege('authenticated', 'core.lessons', 'created_by', 'INSERT')
    and not has_column_privilege('authenticated', 'core.lessons', 'created_by', 'UPDATE')
    and not has_column_privilege('authenticated', 'core.lessons', 'status', 'INSERT')
    and not has_column_privilege('authenticated', 'core.lessons', 'created_at', 'UPDATE'),
  'Anon has no lesson access and clients cannot write author, status or timestamps'
);
select ok(
  not has_table_privilege('anon', 'core.lessons', 'INSERT')
    and not has_table_privilege('anon', 'core.lessons', 'UPDATE')
    and not has_table_privilege('anon', 'core.lessons', 'DELETE')
    and not has_table_privilege('service_role', 'core.lessons', 'SELECT')
    and not has_table_privilege('service_role', 'core.lessons', 'INSERT'),
  'Anon and service_role have no lesson privileges either'
);
select ok(
  not exists (select 1 from pg_catalog.pg_policies
    where schemaname = 'core' and tablename = 'lessons' and 'anon' = any(roles)),
  'No lesson policy applies to anon'
);

select results_eq(
  $$select title, status, topic_id, created_by from core.lessons
    where id = '00000000-0000-4000-8000-000000001901'$$,
  $$values ('Khoảng cách từ điểm đến đường thẳng'::text, 'draft'::text,
    '00000000-0000-4000-8000-000000001702'::uuid,
    '00000000-0000-4000-8000-000000000003'::uuid)$$,
  'The local seed has a sample draft lesson by the sample teacher'
);
select results_eq(
  $$select r.name from core.user_roles as ur join core.roles as r on r.id = ur.role_id
    where ur.user_id = '00000000-0000-4000-8000-000000000003'$$,
  $$values ('Teacher'::text)$$,
  'The sample author is a Teacher only'
);

-- The author defaults to the caller.
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
insert into core.lessons (id, topic_id, title)
values ('00000000-0000-4000-8000-000000001911', '00000000-0000-4000-8000-000000001701', 'New lesson');
select is(
  (select created_by from core.lessons where id = '00000000-0000-4000-8000-000000001911'),
  '00000000-0000-4000-8000-000000000003'::uuid,
  'A new lesson records the caller as its author'
);
select ok(
  (select created_at = now() and updated_at = now() from core.lessons
    where id = '00000000-0000-4000-8000-000000001911'),
  'A new lesson records its creation time'
);
select results_eq(
  $$select status, sort_order, content, lesson_type from core.lessons
    where id = '00000000-0000-4000-8000-000000001911'$$,
  $$values ('draft'::text, 1, null::text, null::text)$$,
  'A new lesson defaults to draft with sort order 1'
);
insert into core.lessons (topic_id, title, created_by, created_at)
values ('00000000-0000-4000-8000-000000001701', 'Spoofed author',
  '00000000-0000-4000-8000-000000000001', now() - interval '1 year');
select is(
  (select created_by from core.lessons where title = 'Spoofed author'),
  '00000000-0000-4000-8000-000000000003'::uuid,
  'A signed-in caller cannot insert a lesson under another author'
);
select is_empty(
  $$select 1 from core.lessons where title = 'Spoofed author' and created_at <> now()$$,
  'A caller cannot backdate a new lesson'
);

-- The trigger pins timestamps on insert, so it is switched off briefly to
-- make the lesson look a day old and show the update moving updated_at.
alter table core.lessons disable trigger lessons_touch;
update core.lessons set created_at = now() - interval '1 day', updated_at = now() - interval '1 day'
where id = '00000000-0000-4000-8000-000000001911';
alter table core.lessons enable trigger lessons_touch;
select lives_ok(
  $$update core.lessons set status = 'published', created_at = now()
    where id = '00000000-0000-4000-8000-000000001911'$$,
  'A lesson can be published'
);
select ok(
  (select updated_at = now() and created_at = now() - interval '1 day' from core.lessons
    where id = '00000000-0000-4000-8000-000000001911'),
  'An update refreshes updated_at and keeps created_at'
);
select throws_ok(
  $$update core.lessons set created_by = '00000000-0000-4000-8000-000000000001'
    where id = '00000000-0000-4000-8000-000000001911'$$,
  '42501', 'lesson author cannot change', 'The lesson author cannot be reassigned'
);
reset request.jwt.claims;
select throws_ok(
  $$insert into core.lessons (topic_id, title)
    values ('00000000-0000-4000-8000-000000001701', 'No author')$$,
  '23502', null, 'A lesson needs an author'
);
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select throws_ok(
  $$insert into core.lessons (topic_id, title)
    values ('00000000-0000-4000-8000-0000000019ff', 'Orphan')$$,
  '23503', null, 'A lesson needs an existing topic'
);
select throws_ok(
  $$insert into core.lessons (topic_id, title) values (null, 'No topic')$$,
  '23502', null, 'A lesson needs a topic'
);
select throws_ok(
  $$insert into core.lessons (topic_id, title)
    values ('00000000-0000-4000-8000-000000001701', '  ')$$,
  '23514', null, 'A lesson title cannot be blank'
);
select throws_ok(
  $$insert into core.lessons (topic_id, title, status)
    values ('00000000-0000-4000-8000-000000001701', 'Bad status', 'archived')$$,
  '23514', null, 'Status is draft or published'
);
select throws_ok(
  $$insert into core.lessons (topic_id, title, status)
    values ('00000000-0000-4000-8000-000000001701', 'Null status', null)$$,
  '23502', null, 'Status cannot be null'
);
select throws_ok(
  $$insert into core.lessons (topic_id, title, sort_order)
    values ('00000000-0000-4000-8000-000000001701', 'Bad order', 0)$$,
  '23514', null, 'Sort order is positive'
);
-- A leaf topic created here, so only the lesson reference can block the delete.
insert into core.topics (id, subject_id, name)
select '00000000-0000-4000-8000-000000001912', id, 'Leaf with lesson'
from core.subjects where code = 'math';
insert into core.lessons (topic_id, title)
values ('00000000-0000-4000-8000-000000001912', 'Pinned lesson');
select throws_like(
  $$delete from core.topics where id = '00000000-0000-4000-8000-000000001912'$$,
  '%lessons_topic_id_fkey%', 'A topic with lessons cannot be deleted'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000001811"}';
select is_empty(
  $$select id from core.lessons$$,
  'A signed-in user without a role reads no lessons'
);
reset role;

select * from finish();
rollback;
