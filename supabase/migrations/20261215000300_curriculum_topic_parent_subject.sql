-- The composite foreign key uses PostgreSQL's constraint triggers to check both
-- changed children and changed parents, including during concurrent writes.
alter table core.topics
  add constraint topics_subject_id_id_key unique (subject_id, id),
  add constraint topics_parent_same_subject_fkey
    foreign key (subject_id, parent_id) references core.topics (subject_id, id),
  drop constraint topics_parent_fkey;

create index idx_topics_parent on core.topics (parent_id, subject_id);
