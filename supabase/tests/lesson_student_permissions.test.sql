-- T019.7: the seeded Student fixture cannot change a lesson by any path
-- (authoring view, learner view, base table, publish, reorder, delete), and
-- the lesson row stays identical before and after.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

-- Fixture: seed lesson 1901 (teacher A) published, plus a draft.
update core.lessons set status = 'published', content = 'Body'
where id = '00000000-0000-4000-8000-000000001901';
insert into core.lessons (id, topic_id, title, content, sort_order, created_by) values
  ('00000000-0000-4000-8000-0000000019b1', '00000000-0000-4000-8000-000000001702',
   'Draft', 'Draft body', 2, '00000000-0000-4000-8000-000000000003');

create temporary table before_rows on commit drop as
select * from core.lessons order by id;

select results_eq(
  $$select r.name::text from core.user_roles as ur join core.roles as r on r.id = ur.role_id
    where ur.user_id = '00000000-0000-4000-8000-000000000001'$$,
  $$values ('Student')$$,
  'The fixture user is only a Student'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select isnt_empty(
  $$select id from api.lessons where id = '00000000-0000-4000-8000-000000001901'$$,
  'The student can read the published lesson'
);

-- Authoring view: its WHERE hides every row from a student by design, so
-- updates and deletes there have nothing to touch.
select is_empty(
  $$select id from api.authoring_lessons$$,
  'The authoring view shows the student no lessons'
);
select is_empty(
  $$update api.authoring_lessons set content = 'Student edit'
    where id = '00000000-0000-4000-8000-000000001901' returning id$$,
  'Editing through the authoring view changes no row'
);
select is_empty(
  $$update api.authoring_lessons set status = 'draft'
    where id = '00000000-0000-4000-8000-000000001901' returning id$$,
  'Unpublishing through the authoring view changes no row'
);
select is_empty(
  $$update api.authoring_lessons set status = 'published'
    where id = '00000000-0000-4000-8000-0000000019b1' returning id$$,
  'Publishing a draft changes no row'
);
select is_empty(
  $$delete from api.authoring_lessons
    where id = '00000000-0000-4000-8000-0000000019b1' returning id$$,
  'Deleting through the authoring view removes no row'
);
-- Learner view: read-only. Base table: the student reads the published row,
-- but no update policy matches it. Deleting it is also stopped by the
-- drafts-only rule, and the student cannot see drafts at all.
select throws_ok(
  $$update api.lessons set content = 'Student edit'
    where id = '00000000-0000-4000-8000-000000001901'$$,
  '42501', null, 'The learner view is read-only'
);
select is_empty(
  $$update core.lessons set content = 'Student edit'
    where id = '00000000-0000-4000-8000-000000001901' returning id$$,
  'Row security stops a content edit on the base table'
);
select is_empty(
  $$update core.lessons set status = 'draft'
    where id = '00000000-0000-4000-8000-000000001901' returning id$$,
  'Row security stops a status change on the base table'
);
select is_empty(
  $$delete from core.lessons
    where id = '00000000-0000-4000-8000-000000001901' returning id$$,
  'Row security stops a delete on the base table'
);
select throws_ok(
  $$select api.reorder_lessons('00000000-0000-4000-8000-000000001702', array[
    '00000000-0000-4000-8000-000000001901']::uuid[])$$,
  'P0002', null, 'The student cannot reorder a lesson they can read'
);

reset role;
select results_eq(
  $$select * from core.lessons order by id$$,
  $$select * from before_rows order by id$$,
  'Every lesson is unchanged after the attempts'
);

select * from finish();
rollback;
