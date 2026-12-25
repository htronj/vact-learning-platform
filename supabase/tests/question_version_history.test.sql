-- T024.4: Verify that historical exam snapshots and attempts pinned to V1
-- retain V1 content and score strictly against V1 answer keys even after V2
-- is published with different content, options, and correct answer key.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(19);

do $$
begin
  perform set_config(
    'test.math_subject_id',
    (select id::text from core.subjects where code = 'math'),
    true
  );
end;
$$;

-- 1. Seed V1 via Teacher One RPC (correct answer = option A, sort_order = 1) and publish it.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

do $$
declare
  v_created record;
begin
  select * into v_created
  from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'V1 historical prompt: $1 + 1 = ?$',
    array['$2$', '$3$', '$4$', '$5$'],
    1,
    null,
    'easy',
    'V1 explanation: 1 + 1 = 2',
    'V1 hint',
    30,
    'v1'
  );
  perform set_config('test.qid', v_created.question_id::text, true);
  perform set_config('test.v1_id', v_created.question_version_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

update core.questions set status = 'published' where id = current_setting('test.qid')::uuid;

select is(
  (select version_no::text || ':' || version_status
   from core.question_versions where id = current_setting('test.v1_id')::uuid),
  '1:published',
  'V1 starts at version_no 1 in published status'
);

do $$
begin
  perform set_config(
    'test.v1_opt_a',
    (select id::text from core.question_options
     where question_version_id = current_setting('test.v1_id')::uuid and sort_order = 1),
    true
  );
  perform set_config(
    'test.v1_opt_b',
    (select id::text from core.question_options
     where question_version_id = current_setting('test.v1_id')::uuid and sort_order = 2),
    true
  );
end;
$$;

-- Create synthetic exam snapshot and historical attempt tables pinned to question_version_id
-- (Assessment tables are introduced in later tasks; this models the Word §31 snapshot contract).
create temporary table temp_exam_questions (
  exam_id uuid not null,
  question_version_id uuid not null references core.question_versions (id),
  points integer not null
) on commit drop;

create temporary table temp_attempt_answers (
  attempt_label text not null primary key,
  exam_id uuid not null,
  question_version_id uuid not null references core.question_versions (id),
  selected_option_id uuid references core.question_options (id)
) on commit drop;

insert into temp_exam_questions (exam_id, question_version_id, points)
values (
  '00000000-0000-4000-8000-000000002491',
  current_setting('test.v1_id')::uuid,
  10
);

insert into temp_attempt_answers (attempt_label, exam_id, question_version_id, selected_option_id)
values
  ('old_v1_pick_a', '00000000-0000-4000-8000-000000002491', current_setting('test.v1_id')::uuid, current_setting('test.v1_opt_a')::uuid),
  ('old_v1_pick_b', '00000000-0000-4000-8000-000000002491', current_setting('test.v1_id')::uuid, current_setting('test.v1_opt_b')::uuid),
  ('old_v1_blank', '00000000-0000-4000-8000-000000002491', current_setting('test.v1_id')::uuid, null);

-- 2. Teacher One spawns V2 draft from published V1.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

do $$
declare
  v_v2 record;
begin
  select * into v_v2 from api.create_question_version(current_setting('test.qid')::uuid);
  perform set_config('test.v2_id', v_v2.question_version_id::text, true);
  perform set_config('test.v2_meta', v_v2.version_no::text || ':' || v_v2.version_status, true);
end;
$$;

select is(
  current_setting('test.v2_meta'),
  '2:draft',
  'V2 spawns at version_no 2 in draft status'
);

-- 3. Teacher One edits V2 content, options, and changes the correct answer to option B (sort_order = 2).
select lives_ok(
  $$select * from api.save_question_draft(
    current_setting('test.math_subject_id')::uuid,
    'V2 revised prompt: $1 + 2 = ?$',
    array['$2$', '$3$', '$4$', '$5$'],
    2,
    current_setting('test.qid')::uuid,
    'medium',
    'V2 explanation: 1 + 2 = 3',
    'V2 hint',
    45,
    'v2'
  )$$,
  'Teacher One can revise V2 draft with new content and answer option B'
);

reset role;
reset request.jwt.claims;

-- 4. Publish V2 and archive V1 as pure status transitions.
select lives_ok(
  $$update core.question_versions set version_status = 'published'
      where id = current_setting('test.v2_id')::uuid;
    update core.question_versions set version_status = 'archived'
      where id = current_setting('test.v1_id')::uuid;$$,
  'Publishing V2 and archiving V1 succeed without mutating V1 content or keys'
);

do $$
begin
  perform set_config(
    'test.v2_opt_a',
    (select id::text from core.question_options
     where question_version_id = current_setting('test.v2_id')::uuid and sort_order = 1),
    true
  );
  perform set_config(
    'test.v2_opt_b',
    (select id::text from core.question_options
     where question_version_id = current_setting('test.v2_id')::uuid and sort_order = 2),
    true
  );
end;
$$;

insert into temp_exam_questions (exam_id, question_version_id, points)
values (
  '00000000-0000-4000-8000-000000002492',
  current_setting('test.v2_id')::uuid,
  10
);

insert into temp_attempt_answers (attempt_label, exam_id, question_version_id, selected_option_id)
values
  ('new_v2_pick_a', '00000000-0000-4000-8000-000000002492', current_setting('test.v2_id')::uuid, current_setting('test.v2_opt_a')::uuid),
  ('new_v2_pick_b', '00000000-0000-4000-8000-000000002492', current_setting('test.v2_id')::uuid, current_setting('test.v2_opt_b')::uuid);

-- 5-7. Verify V1 and V2 content, answer keys, and option IDs stay isolated.
select is(
  (select qv.content || '|' || qv.version_status || '|' || qo.sort_order::text
   from core.question_versions as qv
   join private.question_answer_keys as ak on ak.question_version_id = qv.id
   join core.question_options as qo on qo.id = ak.correct_option_id
   where qv.id = current_setting('test.v1_id')::uuid),
  'V1 historical prompt: $1 + 1 = ?$|archived|1',
  'Archived V1 retains original content and answer option A after V2 is published'
);

select is(
  (select qv.content || '|' || qv.version_status || '|' || qo.sort_order::text
   from core.question_versions as qv
   join private.question_answer_keys as ak on ak.question_version_id = qv.id
   join core.question_options as qo on qo.id = ak.correct_option_id
   where qv.id = current_setting('test.v2_id')::uuid),
  'V2 revised prompt: $1 + 2 = ?$|published|2',
  'Published V2 stores revised content and answer option B independently'
);

select ok(
  not exists (
    select 1
    from core.question_options as o1
    join core.question_options as o2 on o1.id = o2.id
    where o1.question_version_id = current_setting('test.v1_id')::uuid
      and o2.question_version_id = current_setting('test.v2_id')::uuid
  ),
  'V1 and V2 have completely disjoint option IDs'
);

-- 8-13. Reopen and grade historical V1 attempts (including blank vs wrong) and new V2 attempts strictly by pinned question_version_id.
select is(
  (select qv.content || '|' || qv.explanation || '|' || qo.content
   from temp_attempt_answers as aa
   join core.question_versions as qv
     on qv.id = aa.question_version_id
   join core.question_options as qo
     on qo.id = aa.selected_option_id
    and qo.question_version_id = aa.question_version_id
   where aa.attempt_label = 'old_v1_pick_a'),
  'V1 historical prompt: $1 + 1 = ?$|V1 explanation: 1 + 1 = 2|$2$',
  'Reopening historical attempt pinned to V1 returns V1 prompt, explanation, and selected option content'
);

select is(
  (select case when aa.selected_option_id = ak.correct_option_id then eq.points else 0 end
   from temp_attempt_answers as aa
   join temp_exam_questions as eq
     on eq.exam_id = aa.exam_id
    and eq.question_version_id = aa.question_version_id
   join private.question_answer_keys as ak
     on ak.question_version_id = aa.question_version_id
   where aa.attempt_label = 'old_v1_pick_a'),
  10,
  'Historical attempt pinned to V1 awards 10 points for V1 answer option A'
);

select is(
  (select case when aa.selected_option_id = ak.correct_option_id then eq.points else 0 end
   from temp_attempt_answers as aa
   join temp_exam_questions as eq
     on eq.exam_id = aa.exam_id
    and eq.question_version_id = aa.question_version_id
   join private.question_answer_keys as ak
     on ak.question_version_id = aa.question_version_id
   where aa.attempt_label = 'old_v1_pick_b'),
  0,
  'Historical attempt pinned to V1 awards 0 points for option B even though B is correct in V2'
);

select is(
  (select (case when aa.selected_option_id = ak.correct_option_id then eq.points else 0 end)::text
          || '|' || (aa.selected_option_id is null)::text
          || '|' || (select (w.selected_option_id is not null)::text
                     from temp_attempt_answers as w
                     where w.attempt_label = 'old_v1_pick_b')
   from temp_attempt_answers as aa
   join temp_exam_questions as eq
     on eq.exam_id = aa.exam_id
    and eq.question_version_id = aa.question_version_id
   join private.question_answer_keys as ak
     on ak.question_version_id = aa.question_version_id
   where aa.attempt_label = 'old_v1_blank'),
  '0|true|true',
  'Historical blank attempt pinned to V1 awards 0 points while remaining distinct from a wrong answer'
);

select is(
  (select case when aa.selected_option_id = ak.correct_option_id then eq.points else 0 end
   from temp_attempt_answers as aa
   join temp_exam_questions as eq
     on eq.exam_id = aa.exam_id
    and eq.question_version_id = aa.question_version_id
   join private.question_answer_keys as ak
     on ak.question_version_id = aa.question_version_id
   where aa.attempt_label = 'new_v2_pick_b'),
  10,
  'New attempt pinned to V2 awards 10 points for V2 answer option B'
);

select is(
  (select case when aa.selected_option_id = ak.correct_option_id then eq.points else 0 end
   from temp_attempt_answers as aa
   join temp_exam_questions as eq
     on eq.exam_id = aa.exam_id
    and eq.question_version_id = aa.question_version_id
   join private.question_answer_keys as ak
     on ak.question_version_id = aa.question_version_id
   where aa.attempt_label = 'new_v2_pick_a'),
  0,
  'New attempt pinned to V2 awards 0 points for option A even though A was correct in V1'
);

-- 14-17. Immutability guards prevent tampering with archived V1 or published V2.
select throws_ok(
  $$update core.question_versions set content = 'Tampered archived V1'
    where id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Archived V1 cannot be updated after V2 is published'
);

select throws_ok(
  $$delete from core.question_versions where id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Archived V1 cannot be deleted after V2 is published'
);

select throws_ok(
  $$update core.question_versions set content = 'Tampered published V2'
    where id = current_setting('test.v2_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Published V2 cannot be updated directly'
);

select throws_ok(
  $$update private.question_answer_keys set correct_option_id = current_setting('test.v1_opt_b')::uuid
    where question_version_id = current_setting('test.v1_id')::uuid$$,
  '55000',
  'published question version is immutable',
  'Archived V1 private answer key cannot be rewritten'
);

-- 18-19. Authoring version history RPC exposes both V2 (published, B) and V1 (archived, A).
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000003"}';

select is(
  (select count(*)::integer from api.list_question_versions(current_setting('test.qid')::uuid)),
  2,
  'api.list_question_versions returns both published V2 and archived V1'
);

select ok(
  exists (
    select 1
    from api.list_question_versions(current_setting('test.qid')::uuid)
    where version_no = 2
      and version_status = 'published'
      and content = 'V2 revised prompt: $1 + 2 = ?$'
      and correct_option_index = 2
  )
    and exists (
      select 1
      from api.list_question_versions(current_setting('test.qid')::uuid)
      where version_no = 1
        and version_status = 'archived'
        and content = 'V1 historical prompt: $1 + 1 = ?$'
        and correct_option_index = 1
    ),
  'Version history RPC preserves independent V1 and V2 contents, statuses, and answer indices'
);

reset role;
reset request.jwt.claims;

select * from finish();
rollback;
