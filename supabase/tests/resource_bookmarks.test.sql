begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(20);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000003001', 'authenticated', 'authenticated', 'resource-bookmark-owner@example.test'),
  ('00000000-0000-4000-8000-000000003002', 'authenticated', 'authenticated', 'resource-bookmark-other@example.test');

insert into core.resources (id, title, resource_type, external_url, uploaded_by, status, visibility) values
  ('00000000-0000-4000-8000-000000003011', 'Bookmark fixture public one', 'link', 'https://example.test/a',
    '00000000-0000-4000-8000-000000000003', 'published', 'learners'),
  ('00000000-0000-4000-8000-000000003012', 'Bookmark fixture public two', 'link', 'https://example.test/b',
    '00000000-0000-4000-8000-000000000003', 'published', 'learners'),
  ('00000000-0000-4000-8000-000000003013', 'Bookmark fixture private', 'link', 'https://example.test/c',
    '00000000-0000-4000-8000-000000000003', 'published', 'private'),
  ('00000000-0000-4000-8000-000000003014', 'Bookmark fixture hidden topic', 'link', 'https://example.test/d',
    '00000000-0000-4000-8000-000000000003', 'published', 'learners'),
  ('00000000-0000-4000-8000-000000003015', 'Bookmark fixture teacher draft', 'link', 'https://example.test/e',
    '00000000-0000-4000-8000-000000000003', 'ready', 'learners');

insert into core.subjects (id, code, name, sort_order) values
  ('00000000-0000-4000-8000-000000003020', 'bookmark-fixtures', 'Bookmark fixtures', 83);
insert into core.topics (id, subject_id, name, status) values
  ('00000000-0000-4000-8000-000000003021', '00000000-0000-4000-8000-000000003020', 'Hidden bookmark topic', 'draft');
insert into core.topic_resources (topic_id, resource_id) values
  ('00000000-0000-4000-8000-000000003021', '00000000-0000-4000-8000-000000003014');

select ok(
  has_function_privilege('authenticated', 'api.set_resource_bookmark(uuid,boolean)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.set_resource_bookmark(uuid,boolean)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.set_resource_bookmark(uuid,boolean)', 'EXECUTE'),
  'Bookmark RPC is granted only to authenticated callers'
);
select ok(
  not has_table_privilege('authenticated', 'core.resource_bookmarks', 'UPDATE')
    and not has_column_privilege('authenticated', 'core.resource_bookmarks', 'created_at', 'INSERT'),
  'Authenticated callers cannot update bookmarks or set their creation time'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000003001"}';

select lives_ok(
  $$select api.set_resource_bookmark('00000000-0000-4000-8000-000000003011', true)$$,
  'A learner can save a readable resource'
);
select lives_ok(
  $$select api.set_resource_bookmark('00000000-0000-4000-8000-000000003011', true)$$,
  'Saving an already saved resource succeeds'
);
select results_eq(
  $$select resource_id from core.resource_bookmarks$$,
  $$values ('00000000-0000-4000-8000-000000003011'::uuid)$$,
  'The owner sees exactly one bookmark'
);
select throws_ok(
  $$select api.set_resource_bookmark('00000000-0000-4000-8000-000000003013', true)$$,
  'P0002', null, 'An inaccessible resource cannot be saved via the RPC'
);
select throws_ok(
  $$insert into core.resource_bookmarks (user_id, resource_id)
    values ('00000000-0000-4000-8000-000000003001', '00000000-0000-4000-8000-000000003013')$$,
  '42501', null, 'An inaccessible resource cannot be saved directly'
);
select throws_ok(
  $$select api.set_resource_bookmark('00000000-0000-4000-8000-000000003014', true)$$,
  'P0002', null, 'A resource under a hidden topic cannot be saved'
);
select results_eq(
  $$select title, bookmarked from api.search_resources(p_q => 'bookmark fixture', p_sort => 'title')$$,
  $$values ('Bookmark fixture public one'::text, true), ('Bookmark fixture public two'::text, false)$$,
  'Search reports whether the caller saved each visible resource'
);
select results_eq(
  $$select title, total_count from api.search_resources(p_q => 'bookmark fixture', p_saved_only => true)$$,
  $$values ('Bookmark fixture public one'::text, 1::bigint)$$,
  'Saved-only filtering applies before calculating the total'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000003002"}';
select is_empty(
  $$select * from core.resource_bookmarks$$,
  'Another user cannot read the owner bookmark'
);
select throws_ok(
  $$insert into core.resource_bookmarks (user_id, resource_id)
    values ('00000000-0000-4000-8000-000000003001', '00000000-0000-4000-8000-000000003012')$$,
  '42501', null, 'Another user cannot create a bookmark for the owner'
);
select is_empty(
  $$delete from core.resource_bookmarks
    where user_id = '00000000-0000-4000-8000-000000003001' returning resource_id$$,
  'Another user cannot delete the owner bookmark'
);
select results_eq(
  $$select bookmarked from api.search_resources(p_q => 'bookmark fixture public one')$$,
  $$values (false)$$,
  'Search does not reveal bookmarks of another user'
);
select is_empty(
  $$select * from api.search_resources(p_q => 'bookmark fixture', p_saved_only => true)$$,
  'Saved-only search excludes bookmarks of another user'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000003001"}';
select results_eq(
  $$delete from core.resource_bookmarks
    where resource_id = '00000000-0000-4000-8000-000000003011' returning resource_id$$,
  $$values ('00000000-0000-4000-8000-000000003011'::uuid)$$,
  'The owner can remove their bookmark'
);
select lives_ok(
  $$select api.set_resource_bookmark('00000000-0000-4000-8000-000000003011', false)$$,
  'Removing a bookmark that is already absent succeeds'
);
reset role;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok(
  $$select api.set_resource_bookmark('00000000-0000-4000-8000-000000003011', true)$$,
  '42501', null, 'Anonymous callers cannot execute the bookmark RPC'
);
reset role;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select throws_ok(
  $$select api.set_resource_bookmark('00000000-0000-4000-8000-000000003015', true)$$,
  'P0002', null, 'A teacher cannot save their own unpublished resource'
);
select lives_ok(
  $$select api.set_resource_bookmark('00000000-0000-4000-8000-000000003015', false)$$,
  'Removing a bookmark never depends on the resource being visible'
);

select * from finish();
rollback;
