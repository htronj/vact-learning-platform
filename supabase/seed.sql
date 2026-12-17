-- Seed data for local development and testing (non-production mock data only).
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'vact-student-one@example.test'),
  ('00000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'vact-student-two@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000000001', 'Sample Student One'),
  ('00000000-0000-4000-8000-000000000002', 'Sample Student Two')
on conflict (user_id) do update set full_name = excluded.full_name;

-- Sample Math topic tree for local development.
insert into core.topics (id, subject_id, parent_id, name, sort_order)
select topic.id, subject.id, topic.parent_id, topic.name, topic.sort_order
from core.subjects as subject
cross join (values
  ('00000000-0000-4000-8000-000000001701'::uuid, null::uuid, 'Hình học tọa độ Oxy', 1),
  ('00000000-0000-4000-8000-000000001702'::uuid, '00000000-0000-4000-8000-000000001701'::uuid, 'Phương trình đường thẳng', 1),
  ('00000000-0000-4000-8000-000000001703'::uuid, '00000000-0000-4000-8000-000000001701'::uuid, 'Phương trình đường tròn', 2),
  ('00000000-0000-4000-8000-000000001704'::uuid, null::uuid, 'Mũ – logarit', 2),
  ('00000000-0000-4000-8000-000000001705'::uuid, null::uuid, 'Xác suất', 3)
) as topic (id, parent_id, name, sort_order)
where subject.code = 'math'
on conflict (id) do nothing;

-- Sample draft lesson under the Math geometry topic.
insert into core.lessons (id, topic_id, title, content, lesson_type, sort_order)
values (
  '00000000-0000-4000-8000-000000001901',
  '00000000-0000-4000-8000-000000001702',
  'Khoảng cách từ điểm đến đường thẳng',
  'Nội dung minh họa cho môi trường local.',
  'theory',
  1
)
on conflict (id) do nothing;
