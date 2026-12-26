-- T030.4: Verify the seeded V-ACT sample question bank (24 standalone +
-- 3 shared-stimulus groups / 12 grouped questions = 36 published questions),
-- exact spot-check answer keys from docs/seed-answers.md, topic weights, and
-- continued Student/anon isolation against private.question_answer_keys.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(12);

-- 1. Seed author exists with Teacher role only.
select results_eq(
  $$select r.name::text
    from core.user_roles as ur
    join core.roles as r on r.id = ur.role_id
    where ur.user_id = '00000000-0000-4000-8000-000000000004'
    order by r.name$$,
  $$values ('Teacher'::text)$$,
  'Seed author exists with Teacher role only'
);

-- 2. All 36 seeded questions exist and are published with published version 1.
select is(
  (select count(*)::integer
   from core.questions as q
   join core.question_versions as qv on qv.question_id = q.id and qv.version_no = 1
   where q.created_by = '00000000-0000-4000-8000-000000000004'
     and q.status = 'published'
     and qv.version_status = 'published'),
  36,
  'All 36 seeded questions exist in published status with published v1'
);

-- 3. Standalone vs grouped split is 24 / 12.
select is(
  (select
     count(*) filter (where qv.group_version_id is null)::integer
     || '/' ||
     count(*) filter (where qv.group_version_id is not null)::integer
   from core.questions as q
   join core.question_versions as qv on qv.question_id = q.id and qv.version_no = 1
   where q.created_by = '00000000-0000-4000-8000-000000000004'),
  '24/12',
  'Seeded bank has 24 standalone and 12 grouped questions'
);

-- 4. Subject counts match docs/seed-answers.md (vi:10, en:10, math:6, sci:10).
select results_eq(
  $$select s.code::text, count(*)::integer
    from core.questions as q
    join core.question_versions as qv on qv.question_id = q.id and qv.version_no = 1
    join core.subjects as s on s.id = qv.subject_id
    where q.created_by = '00000000-0000-4000-8000-000000000004'
    group by s.code
    order by s.code$$,
  $$values
    ('en'::text, 10),
    ('math'::text, 6),
    ('sci'::text, 10),
    ('vi'::text, 10)$$,
  'Subject distribution matches docs/seed-answers.md (en:10, math:6, sci:10, vi:10)'
);

-- 5. All 3 shared-stimulus groups are published and each links to 4 published questions.
select results_eq(
  $$select g.id, g.status::text, gv.version_status::text, count(qv.id)::integer
    from core.question_groups as g
    join core.question_group_versions as gv on gv.group_id = g.id and gv.version_no = 1
    left join core.question_versions as qv on qv.group_version_id = gv.id and qv.version_status = 'published'
    where g.created_by = '00000000-0000-4000-8000-000000000004'
    group by g.id, g.status, gv.version_status
    order by g.id$$,
  $$values
    ('00000000-0000-4000-8000-000000300001'::uuid, 'published'::text, 'published'::text, 4),
    ('00000000-0000-4000-8000-000000300002'::uuid, 'published'::text, 'published'::text, 4),
    ('00000000-0000-4000-8000-000000300003'::uuid, 'published'::text, 'published'::text, 4)$$,
  'All 3 shared-stimulus groups are published with 4 published questions each'
);

-- 6. Every seeded question has exactly 4 options and 1 valid v1 answer key.
select is(
  (select count(*)::integer
   from core.questions as q
   join core.question_versions as qv on qv.question_id = q.id and qv.version_no = 1
   where q.created_by = '00000000-0000-4000-8000-000000000004'
     and (select count(*) from core.question_options as qo where qo.question_version_id = qv.id) = 4
     and (select count(*) from private.question_answer_keys as ak
          join core.question_options as qo
            on qo.question_version_id = ak.question_version_id
           and qo.id = ak.correct_option_id
          where ak.question_version_id = qv.id
            and ak.scoring_rule_version = 'v1') = 1),
  36,
  'Every seeded question has 4 options and 1 valid v1 private answer key'
);

-- 7. Every seeded question has topic weights summing to 1.0000, 1 primary topic, and matching subject.
select is(
  (select count(*)::integer
   from core.questions as q
   join core.question_versions as qv on qv.question_id = q.id and qv.version_no = 1
   where q.created_by = '00000000-0000-4000-8000-000000000004'
     and (select coalesce(sum(qt.weight), 0) from core.question_topics as qt where qt.question_version_id = qv.id) = 1.0000
     and (select count(*) from core.question_topics as qt where qt.question_version_id = qv.id and qt.is_primary) = 1
     and not exists (
       select 1
       from core.question_topics as qt
       join core.topics as t on t.id = qt.topic_id
       where qt.question_version_id = qv.id
         and t.subject_id is distinct from qv.subject_id
     )),
  36,
  'Every seeded question has topic weights summing to 1.0000 with matching subject'
);

-- 8. Spot-check the 5 Mentor-verified answer keys against docs/seed-answers.md.
select results_eq(
  $$select ak.question_version_id, ak.correct_option_id
    from private.question_answer_keys as ak
    where ak.question_version_id in (
      '00000000-0000-4000-8000-000000302003'::uuid, -- VACT-VI-03
      '00000000-0000-4000-8000-000000302010'::uuid, -- VACT-EN-04
      '00000000-0000-4000-8000-000000302018'::uuid, -- VACT-MATH-06
      '00000000-0000-4000-8000-000000302023'::uuid, -- VACT-SCI-05
      '00000000-0000-4000-8000-000000302036'::uuid  -- VACT-SCI-G1-04
    )
    order by ak.question_version_id$$,
  $$values
    ('00000000-0000-4000-8000-000000302003'::uuid, '00000000-0000-4000-8000-000000303033'::uuid),
    ('00000000-0000-4000-8000-000000302010'::uuid, '00000000-0000-4000-8000-000000303101'::uuid),
    ('00000000-0000-4000-8000-000000302018'::uuid, '00000000-0000-4000-8000-000000303183'::uuid),
    ('00000000-0000-4000-8000-000000302023'::uuid, '00000000-0000-4000-8000-000000303231'::uuid),
    ('00000000-0000-4000-8000-000000302036'::uuid, '00000000-0000-4000-8000-000000303364'::uuid)$$,
  'Spot-checked answer keys match docs/seed-answers.md exactly'
);

-- 9. GRP-SCI-01 table and LaTeX escapes survived SQL insertion uncorrupted.
select ok(
  exists (
    select 1
    from core.question_group_versions
    where id = '00000000-0000-4000-8000-000000300103'::uuid
      and content like '%| Tháng 4 | 200 | 25 | 175 |%'
  )
    and exists (
      select 1
      from core.question_versions
      where id = '00000000-0000-4000-8000-000000302013'::uuid
        and explanation like '%\dfrac%'
        and explanation like '%\sqrt%'
    ),
  'SQL escaping preserved Markdown table pipes and LaTeX backslashes intact'
);

-- 10-12. Student cannot read private answer keys, core.questions, or call authoring RPC.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from private.question_answer_keys$$,
  '42501',
  null,
  'Student cannot read private.question_answer_keys for seeded questions'
);

select throws_ok(
  $$select * from core.questions$$,
  '42501',
  null,
  'Student cannot read core.questions directly'
);

select throws_ok(
  $$select * from api.list_authoring_questions()$$,
  '42501',
  'teacher or admin role required',
  'Student cannot call api.list_authoring_questions'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
