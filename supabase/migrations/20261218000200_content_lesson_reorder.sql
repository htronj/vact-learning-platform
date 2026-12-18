-- T019.6: reorder lessons inside a topic in one transaction.
-- Runs with the caller's rights, so row security decides which lessons move
-- (a Teacher their own, an Admin any). The lessons listed keep the set of
-- sort_order values they already hold and only swap them, so lessons of
-- other authors in the same topic keep their places. Where listed lessons
-- share a value (new lessons default to 1), the slots are spread to distinct
-- increasing values so the new order is stored; that may move a listed lesson
-- past another author's lesson with the same or the next value.

create function api.reorder_lessons(p_topic_id uuid, p_lesson_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer := coalesce(cardinality(p_lesson_ids), 0);
  v_moved integer;
begin
  if v_count = 0 or v_count > 200 then
    raise exception 'between 1 and 200 lessons are required'
      using errcode = '22023';
  end if;
  if (select count(distinct id) from unnest(p_lesson_ids) as t(id)) <> v_count
     or array_position(p_lesson_ids, null) is not null then
    raise exception 'lesson ids must be distinct and not null'
      using errcode = '22023';
  end if;

  -- Lock the rows the caller can update; others stay invisible here.
  perform 1
  from core.lessons as l
  where l.topic_id = p_topic_id and l.id = any (p_lesson_ids)
  order by l.id
  for update;

  with current_slots as (
    select l.id, l.sort_order
    from core.lessons as l
    where l.topic_id = p_topic_id and l.id = any (p_lesson_ids)
  ),
  ranked as (
    select row_number() over (order by sort_order, id) as slot, sort_order
    from current_slots
  ),
  -- Distinct increasing values: slot n gets at least the previous value + 1.
  slots as (
    select slot,
      (max(sort_order - slot) over (order by slot) + slot)::integer as sort_order
    from ranked
  ),
  wanted as (
    select t.id, t.position as slot
    from unnest(p_lesson_ids) with ordinality as t(id, position)
  )
  update core.lessons as l
  set sort_order = s.sort_order
  from wanted as w
  join slots as s on s.slot = w.slot
  where l.id = w.id and l.topic_id = p_topic_id;

  get diagnostics v_moved = row_count;
  if v_moved <> v_count then
    -- Unknown, hidden, foreign or wrong-topic lessons: change nothing.
    raise exception 'lesson not found in topic' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function api.reorder_lessons(uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function api.reorder_lessons(uuid, uuid[]) to authenticated;
