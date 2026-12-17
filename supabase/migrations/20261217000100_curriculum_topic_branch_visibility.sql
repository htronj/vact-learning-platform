-- Owner decision 2026-12-17: hiding a topic hides its whole branch for learners.
-- A topic is visible through api.topics only when it and every ancestor are
-- published (null still counts as published, see 20261217000000).
-- The tree check (20261215000400) keeps the hierarchy acyclic, so the
-- recursion ends. The pilot tree is small; revisit if topic counts grow.

create or replace view api.topics with (security_invoker = true) as
  with recursive visible (id) as (
    select t.id
    from core.topics as t
    where t.parent_id is null and (t.status is null or t.status = 'published')
    union all
    select c.id
    from core.topics as c
    join visible as v on v.id = c.parent_id
    where c.status is null or c.status = 'published'
  )
  select t.id, t.subject_id, s.code as subject_code, t.parent_id, t.name,
    t.description, t.sort_order
  from core.topics as t
  join visible as v on v.id = t.id
  join core.subjects as s on s.id = t.subject_id;
