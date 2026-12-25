-- T026.3 (🔒): Question-to-topic weighted mapping table (`core.question_topics`)
-- per Word §31, §39. Enforces exact `numeric(5,4)` weights with
-- CHECK (0 < weight <= 1), UNIQUE(question_version_id, topic_id) via composite PK,
-- at most one primary topic per version, no-cascade FKs, RLS/least privilege, and
-- published/archived immutability (reusing private.prevent_published_option_or_key_mutation).
-- Note: exact cross-row invariant SUM(weight) = 1 is validated transactionally at
-- publish time in T029.2 so drafts can add/adjust rows safely inside a transaction.

create table core.question_topics (
  -- No cascade: historical topic mappings for published versions must never drop silently.
  question_version_id uuid not null references core.question_versions (id),
  topic_id uuid not null references core.topics (id),
  weight numeric(5, 4) not null check (weight > 0 and weight <= 1),
  is_primary boolean not null default false,
  constraint question_topics_pkey primary key (question_version_id, topic_id)
);

-- Index per Word §39 for reverse lookup by topic; composite PK already covers question_version_id.
create index idx_question_topics_topic on core.question_topics (topic_id);

-- Enforce at most one primary topic per question version at database level.
create unique index uq_question_topics_one_primary
  on core.question_topics (question_version_id)
  where is_primary = true;

-- Reuse T024.2 immutability guard so topic weights on published/archived versions cannot change.
create trigger question_topics_immutable_published
  before insert or update or delete on core.question_topics
  for each row execute function private.prevent_published_option_or_key_mutation();

alter table core.question_topics enable row level security;
revoke all on table core.question_topics from public, anon, authenticated, service_role;
