-- T026.5: Sample-content matrix test covering valid and invalid cases across
-- T026.3 (question_topics numeric weights & primary topic) and T026.4
-- (difficulty CHECK, tags uniqueness, and question_tags filtering).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(14);

do $$
begin
  perform set_config('test.math_id', (select id::text from core.subjects where code = 'math'), true);
  perform set_config('test.vi_id', (select id::text from core.subjects where code = 'vi'), true);
end;
$$;

-- Seed realistic sample topics, questions, and tags (aligned with Q001-V1 design example).
insert into core.topics (id, subject_id, name, sort_order)
values
  ('00000000-0000-4000-8000-000000002701', current_setting('test.math_id')::uuid, 'Logarit', 1),
  ('00000000-0000-4000-8000-000000002702', current_setting('test.math_id')::uuid, 'Hàm số', 2),
  ('00000000-0000-4000-8000-000000002703', current_setting('test.vi_id')::uuid, 'Đọc hiểu văn bản', 1);

insert into core.questions (id, created_by, status)
values
  ('00000000-0000-4000-8000-000000002711', '00000000-0000-4000-8000-000000000003', 'draft'),
  ('00000000-0000-4000-8000-000000002712', '00000000-0000-4000-8000-000000000003', 'draft');

insert into core.question_versions (id, question_id, version_no, version_status, subject_id, difficulty, content)
values
  ('00000000-0000-4000-8000-000000002721', '00000000-0000-4000-8000-000000002711', 1, 'draft', current_setting('test.math_id')::uuid, 'medium', 'Q001-V1: Giải phương trình $\log_2(x - 1) = 3$.'),
  ('00000000-0000-4000-8000-000000002722', '00000000-0000-4000-8000-000000002712', 1, 'draft', current_setting('test.vi_id')::uuid, 'easy', 'Xác định nội dung chính của đoạn văn.');

-- 1-2. Rule: question_topics valid sum (0.7 primary + 0.3 secondary) vs out-of-range weight (1.2).
select lives_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values
      ('00000000-0000-4000-8000-000000002721', '00000000-0000-4000-8000-000000002701', 0.7, true),
      ('00000000-0000-4000-8000-000000002721', '00000000-0000-4000-8000-000000002702', 0.3, false)$$,
  'Valid sample Q001-V1 attaches Logarit (0.7 primary) and Hàm số (0.3 secondary)'
);

select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002722', '00000000-0000-4000-8000-000000002703', 1.2, true)$$,
  '23514',
  null,
  'Invalid sample weight 1.2 is rejected by DB CHECK'
);

select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002722', '00000000-0000-4000-8000-000000002703', 0, true)$$,
  '23514',
  null,
  'Invalid sample weight 0 is rejected by DB CHECK'
);

-- 3-4. Rule: exact numeric sum and single primary topic invariant.
select is(
  (select sum(weight) from core.question_topics where question_version_id = '00000000-0000-4000-8000-000000002721'),
  1.0000::numeric,
  'Sample Q001-V1 exact numeric weight sum equals 1.0000'
);

select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002721', '00000000-0000-4000-8000-000000002703', 0.1, true)$$,
  '23505',
  null,
  'Adding a second primary topic on Q001-V1 is rejected'
);

-- 5-6. Rule: duplicate (question_version_id, topic_id) rejected; single topic 1.0000 valid.
select throws_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002721', '00000000-0000-4000-8000-000000002701', 0.7, false)$$,
  '23505',
  null,
  'Duplicate topic mapping on Q001-V1 is rejected'
);

select lives_ok(
  $$insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000002722', '00000000-0000-4000-8000-000000002703', 1.0, true)$$,
  'Valid single-topic mapping (1.0 primary) inserts cleanly'
);

-- 7-8. Rule: difficulty allows easy/medium/hard and rejects unknown values.
select throws_ok(
  $$update core.question_versions set difficulty = 'extreme'
    where id = '00000000-0000-4000-8000-000000002722'$$,
  '23514',
  null,
  'Invalid difficulty value is rejected'
);

select lives_ok(
  $$update core.question_versions set difficulty = 'hard'
    where id = '00000000-0000-4000-8000-000000002722'$$,
  'Valid difficulty update to hard succeeds'
);

-- 9-12. Rule: tags valid insert, case-insensitive duplicate rejected, attach + filter works, immutability enforced.
insert into core.tags (id, name)
values ('00000000-0000-4000-8000-000000002731', 'Biến đổi logarit');

select throws_ok(
  $$insert into core.tags (name) values ('biến đổi logarit')$$,
  '23505',
  null,
  'Case-insensitive duplicate sample tag is rejected'
);

insert into core.question_tags (question_version_id, tag_id)
values ('00000000-0000-4000-8000-000000002721', '00000000-0000-4000-8000-000000002731');

select is(
  (select count(*)::integer
   from core.question_versions as qv
   join core.question_tags as qt on qt.question_version_id = qv.id
   join core.tags as t on t.id = qt.tag_id
   where qv.difficulty = 'medium' and t.name = 'Biến đổi logarit'),
  1,
  'Sample filter by difficulty=medium and tag=Biến đổi logarit matches Q001-V1'
);

select is(
  (select count(*)::integer
   from core.question_versions as qv
   join core.question_tags as qt on qt.question_version_id = qv.id
   join core.tags as t on t.id = qt.tag_id
   where qv.difficulty = 'hard' and t.name = 'Biến đổi logarit'),
  0,
  'Sample filter by mismatched difficulty=hard and tag=Biến đổi logarit returns 0'
);

update core.question_versions set version_status = 'published'
where id = '00000000-0000-4000-8000-000000002721';

select throws_ok(
  $$update core.question_topics set weight = 0.5
    where question_version_id = '00000000-0000-4000-8000-000000002721'
      and topic_id = '00000000-0000-4000-8000-000000002701'$$,
  '55000',
  'published question version is immutable',
  'Sample published Q001-V1 topic weight cannot be mutated'
);

select throws_ok(
  $$delete from core.question_tags
    where question_version_id = '00000000-0000-4000-8000-000000002721'
      and tag_id = '00000000-0000-4000-8000-000000002731'$$,
  '55000',
  'published question version is immutable',
  'Sample published Q001-V1 tag cannot be removed'
);

select * from finish();
rollback;
