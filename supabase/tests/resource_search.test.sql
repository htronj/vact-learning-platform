begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(20);

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000002541', 'authenticated', 'authenticated', 'resource-search-student@example.test'),
  ('00000000-0000-4000-8000-000000002542', 'authenticated', 'authenticated', 'resource-search-no-role@example.test');
delete from core.user_roles where user_id in (
  '00000000-0000-4000-8000-000000002541', '00000000-0000-4000-8000-000000002542');
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000002541', id from core.roles where name = 'Student';

insert into core.subjects (id, code, name, sort_order) values
  ('00000000-0000-4000-8000-000000002501', 'search-math', 'Search Mathematics', 51),
  ('00000000-0000-4000-8000-000000002502', 'search-english', 'Search English', 52);
insert into core.topics (id, subject_id, parent_id, name, status) values
  ('00000000-0000-4000-8000-000000002511', '00000000-0000-4000-8000-000000002501', null, 'Geometry', 'published'),
  ('00000000-0000-4000-8000-000000002512', '00000000-0000-4000-8000-000000002501', null, 'Algebra', 'published'),
  ('00000000-0000-4000-8000-000000002513', '00000000-0000-4000-8000-000000002502', null, 'Vocabulary', 'published'),
  ('00000000-0000-4000-8000-000000002514', '00000000-0000-4000-8000-000000002501', null, 'Hidden root', 'draft'),
  ('00000000-0000-4000-8000-000000002515', '00000000-0000-4000-8000-000000002501', '00000000-0000-4000-8000-000000002514', 'Hidden child', 'published');

-- Keep distinct fixture times so relevance and newest orders can be compared.
alter table core.resources disable trigger resources_touch;
insert into core.resources (id, title, description, resource_type, storage_path,
    external_url, file_type, file_size, uploaded_by, status, visibility, created_at)
select ('00000000-0000-4000-8000-00000000' || fixture.suffix)::uuid,
  fixture.title, fixture.description, fixture.type, fixture.storage_path, fixture.external_url,
  fixture.file_type, fixture.file_size, '00000000-0000-4000-8000-000000000003',
  fixture.status, fixture.visibility, fixture.created_at::timestamptz
from (values
  ('2521', 'Đề cương Hình học', 'Hình học và bài tập hình học', 'document', 'search-fixture.pdf', null, 'application/pdf', 120000, 'published', 'learners', '2026-12-16 00:00Z'),
  ('2522', 'Minh họa phép chiếu', 'Hình học', 'image', 'search-fixture.png', null, 'image/png', 24000, 'published', 'learners', '2026-12-17 00:00Z'),
  ('2523', 'Video ôn tập', null, 'video', null, 'https://example.test/video', null, null, 'published', 'learners', '2026-12-18 00:00Z'),
  ('2524', 'A — Tự học', null, 'link', null, 'https://example.test/study', null, null, 'published', 'learners', '2026-12-18 00:00Z'),
  ('2525', 'Hình học chờ kiểm tra', null, 'link', null, 'https://example.test/pending', null, null, 'pending', 'learners', '2026-12-18 00:00Z'),
  ('2526', 'Hình học đã kiểm tra', null, 'link', null, 'https://example.test/ready', null, null, 'ready', 'learners', '2026-12-18 00:00Z'),
  ('2527', 'Hình học nội bộ', null, 'link', null, 'https://example.test/private', null, null, 'published', 'private', '2026-12-18 00:00Z'),
  ('2528', 'Hình học đã từ chối', null, 'link', null, 'https://example.test/rejected', null, null, 'rejected', 'learners', '2026-12-18 00:00Z'),
  ('2529', 'Hình học dưới nhánh ẩn', null, 'link', null, 'https://example.test/hidden', null, null, 'published', 'learners', '2026-12-18 00:00Z'),
  ('2530', 'Hình học đã thu hồi', null, 'link', null, 'https://example.test/archived', null, null, 'archived', 'learners', '2026-12-18 00:00Z')
) as fixture(suffix, title, description, type, storage_path, external_url, file_type,
  file_size, status, visibility, created_at);
alter table core.resources enable trigger resources_touch;

insert into core.topic_resources (topic_id, resource_id)
select ('00000000-0000-4000-8000-00000000' || topic)::uuid,
  ('00000000-0000-4000-8000-00000000' || resource)::uuid
from (values ('2511', '2521'), ('2512', '2521'), ('2515', '2521'), ('2511', '2522'),
  ('2513', '2523'), ('2511', '2525'), ('2511', '2526'), ('2511', '2527'),
  ('2511', '2528'), ('2515', '2529'), ('2511', '2530')) as links(topic, resource);

select ok(
  has_function_privilege('authenticated', 'api.search_resources(text,uuid,uuid,text,text,integer,integer,boolean)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.search_resources(text,uuid,uuid,text,text,integer,integer,boolean)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.search_resources(text,uuid,uuid,text,text,integer,integer,boolean)', 'EXECUTE')
    and not has_schema_privilege('authenticated', 'private', 'USAGE'),
  'Only authenticated clients can call the search RPC and its helpers remain private'
);
select throws_ok(
  $$update core.resources set status = 'draft' where title = 'Hình học chờ kiểm tra'$$,
  '23514', null, 'Resources use pending for pre-review uploads and reject the draft status'
);

set local role anon;
select throws_ok(
  $$select * from api.search_resources(null, null, null, null, null, 1, 20)$$,
  '42501', null, 'Anonymous clients cannot execute search'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002541"}';
select results_eq(
  $$select title from api.search_resources('hình học', null, null, null, null, 1, 20)$$,
  $$values ('Đề cương Hình học'::text), ('Minh họa phép chiếu'::text)$$,
  'Accented Vietnamese matches title and description and sorts by relevance by default'
);
select results_eq(
  $$select title from api.search_resources('HINH HOC', null, null, null, null, 1, 20)$$,
  $$values ('Đề cương Hình học'::text), ('Minh họa phép chiếu'::text)$$,
  'Case and Vietnamese accents are normalized consistently'
);
select results_eq(
  $$select title from api.search_resources('hình học', null, null, null, 'newest', 1, 20)$$,
  $$values ('Minh họa phép chiếu'::text), ('Đề cương Hình học'::text)$$,
  'Newest overrides relevance'
);
select results_eq(
  $$select title from api.search_resources(' ', null, null, null, null, 1, 20)$$,
  $$values ('Video ôn tập'::text), ('A — Tự học'::text), ('Minh họa phép chiếu'::text), ('Đề cương Hình học'::text)$$,
  'Blank search lists public library rows newest first, breaking timestamp ties by id'
);
select results_eq(
  $$select id from api.search_resources(null, null, null, null, 'title', 1, 20)$$,
  $$select id from core.resources where status = 'published' and visibility = 'learners' order by title, id$$,
  'Title sorting follows the database collation with id as a tie-breaker'
);
select results_eq(
  $$select title, total_count from api.search_resources(null, null, null, null, 'newest', 2, 2)$$,
  $$values ('Minh họa phép chiếu'::text, 4::bigint), ('Đề cương Hình học'::text, 4::bigint)$$,
  'Second page carries the count of all matching rows'
);
select is_empty(
  $$select * from api.search_resources(null, null, null, null, 'newest', 3, 2)$$,
  'A page beyond the last result has no rows'
);
select results_eq(
  $$select resource_type, total_count from api.search_resources(null, '00000000-0000-4000-8000-000000002501', null, null, null, 1, 20)$$,
  $$values ('image'::text, 2::bigint), ('document'::text, 2::bigint)$$,
  'Subject filtering counts multiple matching links only once'
);
select results_eq(
  $$select resource_type from api.search_resources(null, '00000000-0000-4000-8000-000000002502', null, null, null, 1, 20)$$,
  $$values ('video'::text)$$,
  'A different subject finds the video alone'
);
select results_eq(
  $$select title from api.search_resources(null, null, '00000000-0000-4000-8000-000000002512', null, null, 1, 20)$$,
  $$values ('Đề cương Hình học'::text)$$,
  'Topic filtering uses the requested visible topic'
);
select is_empty(
  $$select title from api.search_resources(null, null, '00000000-0000-4000-8000-000000002515', null, null, 1, 20)$$,
  'Filtering by a hidden topic reveals neither hidden-only nor mixed links'
);
select results_eq(
  $$select title from api.search_resources('hinh hoc', '00000000-0000-4000-8000-000000002501',
    '00000000-0000-4000-8000-000000002511', 'image', 'relevance', 1, 20)$$,
  $$values ('Minh họa phép chiếu'::text)$$,
  'Text, subject, topic and type filters combine'
);
select is_empty(
  $$select id from core.resources where right(id::text, 4) between '2525' and '2530'$$,
  'Row security hides pending, ready, private, rejected, hidden-only and archived resources'
);
select results_eq(
  $$select distinct right(resource_id::text, 4) from core.topic_resources order by 1$$,
  $$values ('2521'::text), ('2522'::text), ('2523'::text)$$,
  'Link row security hides associations to unreadable resources'
);
select results_eq(
  $$select jsonb_object_keys(to_jsonb(r)) from api.search_resources(null, null, null, 'link', null, 1, 1) as r order by 1$$,
  $$values ('bookmarked'::text), ('created_at'::text), ('description'::text), ('file_size'::text), ('file_type'::text),
    ('id'::text), ('resource_type'::text), ('title'::text), ('total_count'::text)$$,
  'The RPC exposes only library metadata and the count'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000002542"}';
select results_eq(
  $$select title from api.search_resources(null, null, null, null, null, 1, 20)$$,
  $$values ('A — Tự học'::text)$$,
  'A signed-in user without an app role sees the unlinked resource'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';
select ok(
  exists (select 1 from core.resources where title = 'Hình học chờ kiểm tra')
  and (select count(*) from api.search_resources(null, null, null, null, null, 1, 20)) = 4,
  'The uploader keeps manager read access and the library still returns learner rows only'
);
reset role;

select * from finish();
rollback;
