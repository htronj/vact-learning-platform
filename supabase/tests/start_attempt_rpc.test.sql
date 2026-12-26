-- T032.2 (🔒 🧠): Atomic `api.start_attempt` snapshot RPC and minimal-privilege
-- `attempt_writer` role verification. Self-contained rolled-back pgTAP fixtures
-- (reusing the seeded 4-section 36-question sample exam ...310001).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(22);

insert into auth.users (id, aud, role, email)
values ('00000000-0000-4000-8000-000000032201', 'authenticated', 'authenticated', 'vact-t322-roleless@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values ('00000000-0000-4000-8000-000000032201', 'T32.2 Roleless')
on conflict (user_id) do nothing;

delete from core.user_roles
where user_id = '00000000-0000-4000-8000-000000032201'::uuid;

-- 1. Least-privilege check on attempt_writer and execute grants.
select ok(
  not has_schema_privilege('attempt_writer', 'auth', 'USAGE')
    and not has_table_privilege('attempt_writer', 'private.question_answer_keys', 'SELECT')
    and not has_column_privilege('attempt_writer', 'core.question_versions', 'explanation', 'SELECT')
    and not has_column_privilege('attempt_writer', 'core.question_versions', 'hint', 'SELECT')
    and not has_column_privilege('attempt_writer', 'core.question_versions', 'content', 'SELECT')
    and not has_column_privilege('attempt_writer', 'core.question_options', 'content', 'SELECT')
    and not has_table_privilege('attempt_writer', 'core.attempts', 'DELETE')
    and not has_table_privilege('attempt_writer', 'core.attempts', 'UPDATE')
    and not has_table_privilege('attempt_writer', 'core.attempt_questions', 'DELETE')
    and not has_table_privilege('attempt_writer', 'core.attempt_questions', 'UPDATE')
    and not has_table_privilege('attempt_writer', 'core.attempt_answers', 'SELECT')
    and not has_table_privilege('attempt_writer', 'core.attempt_mutations', 'SELECT')
    and has_function_privilege('authenticated', 'api.start_attempt(uuid, text, uuid, jsonb, text, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.start_attempt(uuid, text, uuid, jsonb, text, text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.start_attempt(uuid, text, uuid, jsonb, text, text)', 'EXECUTE'),
  'attempt_writer has minimal read/insert grants with zero auth/answer-key/explanation/hint/UPDATE/DELETE access'
);

do $$
declare
  v_math uuid := (select id from core.subjects where code = 'math');
  v_owner uuid := '00000000-0000-4000-8000-000000000003';
begin
  -- Archived parent stimulus group with published group version.
  insert into core.question_groups (id, created_by, status)
  values ('00000000-0000-4000-8000-000000322101', v_owner, 'archived');
  insert into core.question_group_versions (id, group_id, version_no, version_status, title, content)
  values ('00000000-0000-4000-8000-000000322111', '00000000-0000-4000-8000-000000322101', 1, 'published', 'Archived Group', 'Body');

  -- Q1 pub, Q2 draft, Q3 pub version w/ archived parent question, Q4 pub w/ archived parent group.
  insert into core.questions (id, created_by, status)
  values
    ('00000000-0000-4000-8000-000000322201', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000322202', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000322203', v_owner, 'archived'),
    ('00000000-0000-4000-8000-000000322204', v_owner, 'published');

  insert into core.question_versions (id, question_id, version_no, version_status, subject_id, group_version_id, content)
  values
    ('00000000-0000-4000-8000-000000322301', '00000000-0000-4000-8000-000000322201', 1, 'draft', v_math, null, 'T32.2 Q1 pub'),
    ('00000000-0000-4000-8000-000000322302', '00000000-0000-4000-8000-000000322202', 1, 'draft', v_math, null, 'T32.2 Q2 draft'),
    ('00000000-0000-4000-8000-000000322303', '00000000-0000-4000-8000-000000322203', 1, 'published', v_math, null, 'T32.2 Q3 archived parent'),
    ('00000000-0000-4000-8000-000000322304', '00000000-0000-4000-8000-000000322204', 1, 'published', v_math, '00000000-0000-4000-8000-000000322111', 'T32.2 Q4 archived group');

  insert into core.question_options (id, question_version_id, content, sort_order)
  values
    ('00000000-0000-4000-8000-000000322311', '00000000-0000-4000-8000-000000322301', 'Opt 1', 1),
    ('00000000-0000-4000-8000-000000322312', '00000000-0000-4000-8000-000000322301', 'Opt 2', 2);

  update core.question_versions set version_status = 'published' where id = '00000000-0000-4000-8000-000000322301';
  update core.questions set status = 'published' where id = '00000000-0000-4000-8000-000000322201';

  insert into core.exams (id, title, created_by, status)
  values
    ('00000000-0000-4000-8000-000000322401', 'T32.2 Draft Exam', v_owner, 'draft'),
    ('00000000-0000-4000-8000-000000322402', 'T32.2 Archived Exam', v_owner, 'archived'),
    ('00000000-0000-4000-8000-000000322403', 'T32.2 Untimed Published Exam', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000322404', 'T32.2 Empty Published Exam', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000322405', 'T32.2 Corrupt Unpublished Q Exam', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000322406', 'T32.2 Archived Parent Q Exam', v_owner, 'published'),
    ('00000000-0000-4000-8000-000000322407', 'T32.2 Archived Parent Group Exam', v_owner, 'published');

  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, published_at)
  values
    ('00000000-0000-4000-8000-000000322501', '00000000-0000-4000-8000-000000322401', 1, 'draft', 30, null),
    ('00000000-0000-4000-8000-000000322502', '00000000-0000-4000-8000-000000322402', 1, 'archived', 30, null),
    ('00000000-0000-4000-8000-000000322503', '00000000-0000-4000-8000-000000322403', 1, 'draft', null, null),
    ('00000000-0000-4000-8000-000000322505', '00000000-0000-4000-8000-000000322404', 1, 'published', 30, now()),
    ('00000000-0000-4000-8000-000000322506', '00000000-0000-4000-8000-000000322405', 1, 'draft', 30, null),
    ('00000000-0000-4000-8000-000000322507', '00000000-0000-4000-8000-000000322406', 1, 'draft', 30, null),
    ('00000000-0000-4000-8000-000000322508', '00000000-0000-4000-8000-000000322407', 1, 'draft', 30, null);

  insert into core.exam_sections (id, exam_version_id, subject_id, title, sort_order)
  values
    ('00000000-0000-4000-8000-000000322603', '00000000-0000-4000-8000-000000322503', v_math, 'Untimed Math', 1),
    ('00000000-0000-4000-8000-000000322606', '00000000-0000-4000-8000-000000322506', v_math, 'Corrupt Math', 1),
    ('00000000-0000-4000-8000-000000322607', '00000000-0000-4000-8000-000000322507', v_math, 'ArchQ Math', 1),
    ('00000000-0000-4000-8000-000000322608', '00000000-0000-4000-8000-000000322508', v_math, 'ArchG Math', 1);

  insert into core.exam_questions (id, exam_section_id, question_version_id, points, sort_order)
  values
    ('00000000-0000-4000-8000-000000322703', '00000000-0000-4000-8000-000000322603', '00000000-0000-4000-8000-000000322301', 15, 1),
    ('00000000-0000-4000-8000-000000322706', '00000000-0000-4000-8000-000000322606', '00000000-0000-4000-8000-000000322302', 10, 1),
    ('00000000-0000-4000-8000-000000322707', '00000000-0000-4000-8000-000000322607', '00000000-0000-4000-8000-000000322303', 10, 1),
    ('00000000-0000-4000-8000-000000322708', '00000000-0000-4000-8000-000000322608', '00000000-0000-4000-8000-000000322304', 10, 1);

  update core.exam_versions
  set version_status = 'published', published_at = now()
  where id in (
    '00000000-0000-4000-8000-000000322503'::uuid,
    '00000000-0000-4000-8000-000000322506'::uuid,
    '00000000-0000-4000-8000-000000322507'::uuid,
    '00000000-0000-4000-8000-000000322508'::uuid
  );

  -- Draft v2 on untimed published exam (...322403).
  insert into core.exam_versions (id, exam_id, version_no, version_status, duration_minutes, published_at)
  values ('00000000-0000-4000-8000-000000322504', '00000000-0000-4000-8000-000000322403', 2, 'draft', 60, null);
end;
$$;

-- 2-11. Auth, validation, and draft/archived/cross-exam guards.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001')$$,
  '42501', 'authentication required', 'Missing sub cannot start attempt'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000032201"}';
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001')$$,
  '42501', 'assigned role required', 'Roleless authenticated user cannot start attempt'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select * from api.start_attempt(null)$$,
  '22023', 'exam_id is required', 'Null exam_id is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'BOGUS')$$,
  '22023', 'invalid attempt mode', 'Invalid attempt mode is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', null)$$,
  '22023', 'invalid attempt mode', 'Null attempt mode is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000322999')$$,
  'P0002', 'exam not found', 'Missing exam returns P0002'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000322401')$$,
  'P0002', 'exam not found', 'Draft exam cannot be started'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000322402')$$,
  'P0002', 'exam not found', 'Archived exam cannot be started'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000322403', 'EXAM', '00000000-0000-4000-8000-000000322504')$$,
  'P0002', 'exam not found', 'Draft v2 on published exam cannot be started'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000322403', 'EXAM', '00000000-0000-4000-8000-000000322501')$$,
  'P0002', 'exam not found', 'Cross-exam version_id cannot be started'
);

reset role;
reset request.jwt.claims;

-- 12. Zero attempt or attempt_question rows created by rejected calls (including sample exam ...310101).
select is(
  (
    select count(*)::integer
    from core.attempts
    where exam_version_id in (
      '00000000-0000-4000-8000-000000310101'::uuid,
      '00000000-0000-4000-8000-000000322501'::uuid,
      '00000000-0000-4000-8000-000000322502'::uuid,
      '00000000-0000-4000-8000-000000322503'::uuid,
      '00000000-0000-4000-8000-000000322504'::uuid
    )
  ) + (
    select count(*)::integer
    from core.attempt_questions
    where attempt_id not in (select id from core.attempts)
  ),
  0,
  'Rejected start_attempt calls create zero attempt or orphan attempt_question rows'
);

-- 13-14. Student starts attempt on seeded 4-section 36-question sample exam (...310001).
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_res record;
begin
  select * into v_res from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null);
  perform set_config('test.sample_attempt_id', v_res.attempt_id::text, true);
  perform set_config('test.sample_ok', (
    v_res.exam_id = '00000000-0000-4000-8000-000000310001'::uuid
    and v_res.exam_version_id = '00000000-0000-4000-8000-000000310101'::uuid
    and v_res.mode = 'EXAM'
    and v_res.status = 'IN_PROGRESS'
    and v_res.revision = 0
    and v_res.max_score = 360.00
    and v_res.question_count = 36
    and v_res.server_now = v_res.started_at
    and v_res.expires_at = v_res.started_at + interval '45 minutes'
  )::text, true);
end;
$$;

select is(
  current_setting('test.sample_ok'),
  'true',
  'start_attempt creates timed IN_PROGRESS attempt with expires_at=+45m, max_score=360.00, revision=0, question_count=36'
);

reset role;
reset request.jwt.claims;

select ok(
  (
    with expected as (
      select
        eq.id as exam_question_id,
        eq.question_version_id,
        eq.points,
        row_number() over (order by es.sort_order asc, eq.sort_order asc)::integer as expected_order,
        (
          select pg_catalog.array_agg(qo.id order by qo.sort_order asc)
          from core.question_options as qo
          where qo.question_version_id = eq.question_version_id
        ) as expected_options
      from core.exam_sections as es
      join core.exam_questions as eq on eq.exam_section_id = es.id
      where es.exam_version_id = '00000000-0000-4000-8000-000000310101'::uuid
    ),
    actual as (
      select aq.exam_question_id, aq.question_version_id, aq.points, aq.sort_order, aq.option_order
      from core.attempt_questions as aq
      where aq.attempt_id = current_setting('test.sample_attempt_id')::uuid
    )
    select (select count(*) from actual) = 36
       and not exists (
         select 1
         from expected as e
         full outer join actual as a on a.exam_question_id = e.exam_question_id
         where a.exam_question_id is null
            or e.exam_question_id is null
            or a.question_version_id is distinct from e.question_version_id
            or a.points is distinct from e.points
            or a.sort_order is distinct from e.expected_order
            or a.option_order is distinct from e.expected_options
       )
       and not exists (
         select 1
         from actual as a
         join core.question_versions as qv on qv.id = a.question_version_id
         join core.questions as q on q.id = qv.question_id
         where qv.version_status <> 'published' or q.status <> 'published'
       )
  ),
  'Snapshot matches exact 36-question exam order, version IDs, points, parent published status, and authored option_order'
);

-- 15. Untimed published exam picks published v1 (...322503) over draft v2 (...322504).
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select results_eq(
  $$select exam_version_id, status::text, (expires_at is null), max_score, question_count
    from api.start_attempt('00000000-0000-4000-8000-000000322403', 'TOPIC_PRACTICE', null)$$,
  $$values ('00000000-0000-4000-8000-000000322503'::uuid, 'IN_PROGRESS'::text, true, 15.00::numeric, 1)$$,
  'Untimed published exam starts on published v1 (ignoring draft v2) with null expires_at and max_score=15.00'
);

-- 16-22. Atomicity: empty, unpublished Q, archived parent Q, and archived parent group leave zero orphan attempts.
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000322404')$$,
  '55000', 'exam version has no questions', 'Empty published exam version is rejected'
);

reset role;
reset request.jwt.claims;

select is(
  (select count(*)::integer from core.attempts where exam_version_id = '00000000-0000-4000-8000-000000322505'::uuid),
  0,
  'Empty published exam leaves zero orphan attempt rows'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000322405')$$,
  '55000', 'exam contains unpublished question version', 'Published exam with unpublished question is rejected'
);

reset role;
reset request.jwt.claims;

select is(
  (select count(*)::integer from core.attempts where exam_version_id = '00000000-0000-4000-8000-000000322506'::uuid),
  0,
  'Unpublished-question exam leaves zero orphan attempt rows'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000322406')$$,
  '55000', 'exam contains unpublished question version', 'Published exam with archived parent question is rejected'
);

select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000322407')$$,
  '55000', 'exam contains unpublished question group version', 'Published exam with archived parent stimulus group is rejected'
);

reset role;
reset request.jwt.claims;

select is(
  (
    select count(*)::integer
    from core.attempts
    where exam_version_id in (
      '00000000-0000-4000-8000-000000322507'::uuid,
      '00000000-0000-4000-8000-000000322508'::uuid
    )
  ),
  0,
  'Archived parent question/group exams leave zero orphan attempt rows'
);

select * from finish();
rollback;
