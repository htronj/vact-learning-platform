-- T032.3: Validated group-preserving question order and shuffled option order
-- persisted via `api.start_attempt(..., p_snapshot_order)`.
-- Reuses the seeded 4-section 36-question sample exam (...310001).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

-- 1. Function signature replaced cleanly: 6-arg exists with least privilege, 3-arg and 4-arg removed.
select ok(
  to_regprocedure('api.start_attempt(uuid, text, uuid)') is null
    and to_regprocedure('api.start_attempt(uuid, text, uuid, jsonb)') is null
    and to_regprocedure('api.start_attempt(uuid, text, uuid, jsonb, text, text)') is not null
    and has_function_privilege('authenticated', 'api.start_attempt(uuid, text, uuid, jsonb, text, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'api.start_attempt(uuid, text, uuid, jsonb, text, text)', 'EXECUTE')
    and not has_function_privilege('service_role', 'api.start_attempt(uuid, text, uuid, jsonb, text, text)', 'EXECUTE'),
  '6-arg api.start_attempt replaces older signatures with EXECUTE restricted to authenticated'
);

-- Build valid shuffled (reversed sections & reversed options, keeping groups contiguous)
-- plus invalid payloads from the seeded sample exam (...310101).
do $$
declare
  v_valid jsonb;
  v_split_group jsonb;
  v_dup_q jsonb;
  v_foreign_q jsonb;
  v_dup_opt jsonb;
  v_foreign_opt jsonb;
  v_missing_opt jsonb;
  v_first_id uuid;
  v_last_id uuid;
begin
  -- Order standalone questions reversed inside each section, keep groups contiguous, reverse option_order.
  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'exam_question_id', eq.id,
      'option_order', (
        select pg_catalog.jsonb_agg(qo.id order by qo.sort_order desc)
        from core.question_options as qo
        where qo.question_version_id = eq.question_version_id
      )
    )
    order by es.sort_order asc, (qv.group_version_id is not null) desc, coalesce(qv.group_version_id::text, ''), eq.sort_order desc
  )
  into v_valid
  from core.exam_sections as es
  join core.exam_questions as eq on eq.exam_section_id = es.id
  join core.question_versions as qv on qv.id = eq.question_version_id
  where es.exam_version_id = '00000000-0000-4000-8000-000000310101'::uuid;

  perform set_config('test.valid_order', v_valid::text, true);

  -- Split group: move standalone VI question between grouped VI questions (indices 0..3 -> 0, 4, 1, 2, 3, ...).
  select pg_catalog.jsonb_agg(x.val order by x.new_pos)
  into v_split_group
  from (
    select
      val,
      case
        when pos = 5 then 1.5
        else pos::numeric
      end as new_pos
    from pg_catalog.jsonb_array_elements(v_valid) with ordinality as t(val, pos)
  ) as x;
  perform set_config('test.split_group', v_split_group::text, true);

  -- Duplicate exam_question_id (replace element 1 with element 0).
  v_dup_q := pg_catalog.jsonb_set(v_valid, '{1}', v_valid->0);
  perform set_config('test.dup_q', v_dup_q::text, true);

  -- Foreign exam_question_id.
  v_foreign_q := pg_catalog.jsonb_set(
    v_valid, '{0,exam_question_id}', '"00000000-0000-4000-8000-000000323999"'::jsonb
  );
  perform set_config('test.foreign_q', v_foreign_q::text, true);

  -- Duplicate option ID in option_order.
  v_first_id := (v_valid->0->'option_order'->>0)::uuid;
  v_last_id := (v_valid->1->'option_order'->>0)::uuid;
  v_dup_opt := pg_catalog.jsonb_set(v_valid, '{0,option_order,1}', pg_catalog.to_jsonb(v_first_id));
  perform set_config('test.dup_opt', v_dup_opt::text, true);

  -- Foreign option ID (taken from another question).
  v_foreign_opt := pg_catalog.jsonb_set(v_valid, '{0,option_order,0}', pg_catalog.to_jsonb(v_last_id));
  perform set_config('test.foreign_opt', v_foreign_opt::text, true);

  -- Missing option ID (3 options instead of 4).
  v_missing_opt := pg_catalog.jsonb_set(v_valid, '{0,option_order}', (v_valid->0->'option_order') - 0);
  perform set_config('test.missing_opt', v_missing_opt::text, true);
end;
$$;

-- 2. Valid shuffled group-preserving order persists exact sort_order & reversed option_order.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

do $$
declare
  v_attempt_id uuid;
begin
  select attempt_id into v_attempt_id
  from api.start_attempt(
    '00000000-0000-4000-8000-000000310001',
    'EXAM',
    null,
    current_setting('test.valid_order')::jsonb
  );
  perform set_config('test.attempt_id', v_attempt_id::text, true);
end;
$$;

reset role;
reset request.jwt.claims;

select ok(
  (
    with expected as (
      select
        (item.val->>'exam_question_id')::uuid as eq_id,
        item.pos::integer as expected_sort,
        (
          select pg_catalog.array_agg(o.id_text::uuid order by o.ord asc)
          from pg_catalog.jsonb_array_elements_text(item.val->'option_order') with ordinality as o(id_text, ord)
        ) as expected_opts
      from pg_catalog.jsonb_array_elements(current_setting('test.valid_order')::jsonb) with ordinality as item(val, pos)
    ),
    actual as (
      select exam_question_id, sort_order, option_order
      from core.attempt_questions
      where attempt_id = current_setting('test.attempt_id')::uuid
    )
    select (select count(*) from actual) = 36
       and not exists (
         select 1
         from expected as e
         full outer join actual as a on a.exam_question_id = e.eq_id
         where a.exam_question_id is null
            or e.eq_id is null
            or a.sort_order is distinct from e.expected_sort
            or a.option_order is distinct from e.expected_opts
       )
  ),
  'Valid shuffled snapshot_order persists exact question order and reversed option_order for all 36 rows'
);

-- 3-11. All invalid snapshot_order payloads are rejected with 22023.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';

select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, '{}'::jsonb)$$,
  '22023', 'invalid snapshot order', 'Non-array snapshot_order is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, '[]'::jsonb)$$,
  '22023', 'invalid snapshot order', 'Wrong length snapshot_order is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, current_setting('test.dup_q')::jsonb)$$,
  '22023', 'invalid snapshot order', 'Duplicate exam_question_id is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, current_setting('test.foreign_q')::jsonb)$$,
  '22023', 'invalid snapshot order', 'Foreign exam_question_id is rejected'
);
select throws_ok(
  $$select * from api.start_attempt(
      '00000000-0000-4000-8000-000000310001', 'EXAM', null,
      pg_catalog.jsonb_set(current_setting('test.valid_order')::jsonb, '{0,exam_question_id}', '"not-a-uuid"'::jsonb)
    )$$,
  '22023', 'invalid snapshot order', 'Malformed exam_question_id UUID is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, current_setting('test.dup_opt')::jsonb)$$,
  '22023', 'invalid snapshot order', 'Duplicate option ID in option_order is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, current_setting('test.foreign_opt')::jsonb)$$,
  '22023', 'invalid snapshot order', 'Foreign option ID in option_order is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, current_setting('test.missing_opt')::jsonb)$$,
  '22023', 'invalid snapshot order', 'Missing option ID in option_order is rejected'
);
select throws_ok(
  $$select * from api.start_attempt(
      '00000000-0000-4000-8000-000000310001', 'EXAM', null,
      pg_catalog.jsonb_set(current_setting('test.valid_order')::jsonb, '{0}', (current_setting('test.valid_order')::jsonb->0) - 'option_order')
    )$$,
  '22023', 'invalid snapshot order', 'Missing option_order key is rejected'
);
select throws_ok(
  $$select * from api.start_attempt('00000000-0000-4000-8000-000000310001', 'EXAM', null, current_setting('test.split_group')::jsonb)$$,
  '22023', 'invalid snapshot order', 'Split shared-stimulus group is rejected'
);

reset role;
reset request.jwt.claims;

-- 12. Only the 1 valid attempt exists on sample exam ...310101.
select is(
  (select count(*)::integer from core.attempts where exam_version_id = '00000000-0000-4000-8000-000000310101'::uuid),
  1,
  'All rejected snapshot_order calls create zero extra attempt rows'
);

select * from finish();
rollback;
