-- T040.1: Learning Analytics tables (`core.attempt_topic_results`,
-- `core.student_subject_stats`, `core.daily_learning_stats`) per Word §33, §39, §40.
-- Blank answers are tracked separately from wrong/answered counts and weights so
-- blanks are never miscounted as wrong and zero-denominator accuracy stays NULL
-- ("chưa đủ dữ liệu" instead of 0%).
-- All tables stay inside schema `core` (outside Data API exposure) with RLS
-- enabled and zero direct grants to public, anon, authenticated, or service_role.

create table core.attempt_topic_results (
  -- No cascade: deleting an attempt or topic must not silently drop historical analytics.
  attempt_id uuid not null references core.attempts (id),
  topic_id uuid not null references core.topics (id),
  correct_weight numeric(12, 4) not null default 0 check (correct_weight >= 0),
  total_weight numeric(12, 4) not null default 0 check (total_weight >= 0),
  blank_weight numeric(12, 4) not null default 0 check (blank_weight >= 0),
  accuracy numeric(5, 2) check (accuracy is null or (accuracy >= 0 and accuracy <= 100)),
  primary key (attempt_id, topic_id),
  constraint ck_attempt_topic_results_correct_le_total check (
    correct_weight <= total_weight
  ),
  constraint ck_attempt_topic_results_accuracy_null_iff_zero check (
    (total_weight = 0) = (accuracy is null)
  )
);

-- Reverse lookup by topic; composite PK already covers attempt_id lookups.
create index idx_attempt_topic_results_topic
  on core.attempt_topic_results (topic_id);

alter table core.attempt_topic_results enable row level security;
revoke all on table core.attempt_topic_results from public, anon, authenticated, service_role;

create table core.student_subject_stats (
  user_id uuid not null references core.profiles (user_id),
  subject_id uuid not null references core.subjects (id),
  total_answered integer not null default 0 check (total_answered >= 0),
  total_correct integer not null default 0 check (total_correct >= 0),
  total_wrong integer not null default 0 check (total_wrong >= 0),
  total_blank integer not null default 0 check (total_blank >= 0),
  accuracy numeric(5, 2) check (accuracy is null or (accuracy >= 0 and accuracy <= 100)),
  updated_at timestamptz not null default now(),
  primary key (user_id, subject_id),
  constraint ck_student_subject_stats_correct_le_answered check (
    total_correct <= total_answered
  ),
  constraint ck_student_subject_stats_answered_breakdown check (
    total_correct + total_wrong = total_answered
  ),
  constraint ck_student_subject_stats_accuracy_null_iff_zero check (
    (total_answered = 0) = (accuracy is null)
  )
);

alter table core.student_subject_stats enable row level security;
revoke all on table core.student_subject_stats from public, anon, authenticated, service_role;

create table core.daily_learning_stats (
  user_id uuid not null references core.profiles (user_id),
  study_date date not null,
  questions_answered integer not null default 0 check (questions_answered >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  wrong_count integer not null default 0 check (wrong_count >= 0),
  blank_count integer not null default 0 check (blank_count >= 0),
  study_seconds integer not null default 0 check (study_seconds >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, study_date),
  constraint ck_daily_learning_stats_correct_le_answered check (
    correct_count <= questions_answered
  ),
  constraint ck_daily_learning_stats_answered_breakdown check (
    correct_count + wrong_count = questions_answered
  )
);

alter table core.daily_learning_stats enable row level security;
revoke all on table core.daily_learning_stats from public, anon, authenticated, service_role;
