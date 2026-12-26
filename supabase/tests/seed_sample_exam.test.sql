-- T031.4: Verify the seeded 4-section V-ACT sample exam (36 published T030
-- questions, 360.00 total points, 45 minutes) and Student safe read access.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);

-- 1. Exam exists, published, owned by dedicated seed author (...0004).
select results_eq(
  $$select status::text, exam_type::text, created_by
    from core.exams
    where id = '00000000-0000-4000-8000-000000310001'::uuid$$,
  $$values ('published'::text, 'full_mock'::text, '00000000-0000-4000-8000-000000000004'::uuid)$$,
  'Sample exam exists as published full_mock owned by seed author'
);

-- 2. Version 1 is published with published_at, 45 minutes, vact_standard.
select results_eq(
  $$select version_no, version_status::text, duration_minutes, scoring_method::text, (published_at is not null)
    from core.exam_versions
    where id = '00000000-0000-4000-8000-000000310101'::uuid$$,
  $$values (1, 'published'::text, 45, 'vact_standard'::text, true)$$,
  'Sample exam v1 is published with duration=45 and scoring_method=vact_standard'
);

-- 3. Four ordered sections match vi, en, math, sci with exact question counts (10, 10, 6, 10).
select results_eq(
  $$select es.sort_order, s.code, count(eq.id)::integer
    from core.exam_sections as es
    join core.subjects as s on s.id = es.subject_id
    left join core.exam_questions as eq on eq.exam_section_id = es.id
    where es.exam_version_id = '00000000-0000-4000-8000-000000310101'::uuid
    group by es.sort_order, s.code
    order by es.sort_order$$,
  $$values
    (1, 'vi'::text, 10),
    (2, 'en'::text, 10),
    (3, 'math'::text, 6),
    (4, 'sci'::text, 10)$$,
  'Sample exam has 4 ordered sections with 10/10/6/10 questions'
);

-- 4. Total points = 360.00 across 36 pinned published question versions.
select results_eq(
  $$select count(*)::integer, coalesce(sum(eq.points), 0)::numeric
    from core.exam_sections as es
    join core.exam_questions as eq on eq.exam_section_id = es.id
    join core.question_versions as qv on qv.id = eq.question_version_id
    join core.questions as q on q.id = qv.question_id
    where es.exam_version_id = '00000000-0000-4000-8000-000000310101'::uuid
      and qv.version_status = 'published'
      and q.status = 'published'$$,
  $$values (36, 360.00::numeric)$$,
  'All 36 pinned question versions and parents are published totaling 360.00 points'
);

-- 5. Zero subject mismatches across all 4 sections.
select is(
  (
    select count(*)::integer
    from core.exam_sections as es
    join core.exam_questions as eq on eq.exam_section_id = es.id
    join core.question_versions as qv on qv.id = eq.question_version_id
    where es.exam_version_id = '00000000-0000-4000-8000-000000310101'::uuid
      and qv.subject_id is distinct from es.subject_id
  ),
  0,
  'Every pinned question matches its section subject'
);

-- 6. All 3 distinct published shared-stimulus groups (12 grouped questions) are linked properly.
select results_eq(
  $$select count(distinct qv.group_version_id)::integer, count(*)::integer
    from core.exam_sections as es
    join core.exam_questions as eq on eq.exam_section_id = es.id
    join core.question_versions as qv on qv.id = eq.question_version_id
    join core.question_group_versions as gv on gv.id = qv.group_version_id
    join core.question_groups as qg on qg.id = gv.group_id
    where es.exam_version_id = '00000000-0000-4000-8000-000000310101'::uuid
      and gv.version_status = 'published'
      and qg.status = 'published'$$,
  $$values (3, 12)$$,
  'Sample exam includes all 3 distinct published stimulus groups (12 questions)'
);

-- 7. Published sample exam v1 is immutable.
select throws_ok(
  $$update core.exam_versions set duration_minutes = 120
    where id = '00000000-0000-4000-8000-000000310101'::uuid$$,
  '55000', 'published exam version is immutable', 'Sample exam v1 is locked immutably after publish'
);

-- 8-9. Student can list and read sample exam via safe RPCs with zero secret key leakage.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select version_no, section_count, question_count, total_points
    from api.list_exams('published', 50, 0)
    where exam_id = '00000000-0000-4000-8000-000000310001'::uuid$$,
  $$values (1, 4, 36, 360.00::numeric)$$,
  'Student list_exams returns seeded sample exam with 4 sections, 36 questions, 360.00 points'
);

select ok(
  (
    with d as (
      select api.get_exam_detail('00000000-0000-4000-8000-000000310001'::uuid) as payload
    )
    select (payload->>'section_count')::int = 4
       and (payload->>'question_count')::int = 36
       and (payload->>'total_points')::numeric = 360
       and (payload->'sections'->0->>'subject_code') = 'vi'
       and (payload->'sections'->1->>'subject_code') = 'en'
       and (payload->'sections'->2->>'subject_code') = 'math'
       and (payload->'sections'->3->>'subject_code') = 'sci'
       and jsonb_array_length(payload->'sections'->0->'questions') = 10
       and jsonb_array_length(payload->'sections'->1->'questions') = 10
       and jsonb_array_length(payload->'sections'->2->'questions') = 6
       and jsonb_array_length(payload->'sections'->3->'questions') = 10
       and not pg_catalog.jsonb_path_exists(payload, '$.**.correct_option_id')
       and not pg_catalog.jsonb_path_exists(payload, '$.**.explanation')
       and not pg_catalog.jsonb_path_exists(payload, '$.**.hint')
       and not pg_catalog.jsonb_path_exists(payload, '$.**.scoring_rule_version')
    from d
  ),
  'Student get_exam_detail returns full ordered 4-section 36-question DTO with zero secret key leakage'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
