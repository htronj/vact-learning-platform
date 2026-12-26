-- Seed data for local development and testing (non-production mock data only).
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'vact-student-one@example.test'),
  ('00000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'vact-student-two@example.test'),
  ('00000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'vact-teacher-one@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000000001', 'Sample Student One'),
  ('00000000-0000-4000-8000-000000000002', 'Sample Student Two'),
  ('00000000-0000-4000-8000-000000000003', 'Sample Teacher One')
on conflict (user_id) do update set full_name = excluded.full_name;

-- The sample teacher is a Teacher only (sign-up provisioning adds Student).
delete from core.user_roles where user_id = '00000000-0000-4000-8000-000000000003';
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000000003', id from core.roles where name = 'Teacher';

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
insert into core.lessons (id, topic_id, title, content, lesson_type, sort_order, created_by)
values (
  '00000000-0000-4000-8000-000000001901',
  '00000000-0000-4000-8000-000000001702',
  'Khoảng cách từ điểm đến đường thẳng',
  'Nội dung minh họa cho môi trường local.',
  'theory',
  1,
  '00000000-0000-4000-8000-000000000003'
)
on conflict (id) do nothing;

-- T030.4: Seed V-ACT sample question bank (synthetic local data only).
-- Dedicated seed author keeps Sample Teacher One (...0003) isolated for RPC tests.
-- Do NOT add new Math topics here; reuse ...1701–...1705 so topics.test.sql stays green.
insert into auth.users (id, aud, role, email)
values
  ('00000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'vact-seed-author@example.test')
on conflict (id) do nothing;

insert into core.profiles (user_id, full_name)
values
  ('00000000-0000-4000-8000-000000000004', 'Sample Seed Author')
on conflict (user_id) do update set full_name = excluded.full_name;

delete from core.user_roles where user_id = '00000000-0000-4000-8000-000000000004';
insert into core.user_roles (user_id, role_id)
select '00000000-0000-4000-8000-000000000004', id from core.roles where name = 'Teacher';

insert into core.topics (id, subject_id, parent_id, name, sort_order)
select topic.id, subject.id, null::uuid, topic.name, topic.sort_order
from (values
  ('00000000-0000-4000-8000-000000001711'::uuid, 'vi', 'Đọc hiểu văn bản', 1),
  ('00000000-0000-4000-8000-000000001712'::uuid, 'vi', 'Tiếng Việt & Tu từ', 2),
  ('00000000-0000-4000-8000-000000001713'::uuid, 'vi', 'Ngữ pháp & Diễn đạt', 3),
  ('00000000-0000-4000-8000-000000001721'::uuid, 'en', 'Ngữ pháp & Cấu trúc', 1),
  ('00000000-0000-4000-8000-000000001722'::uuid, 'en', 'Từ vựng & Ngữ nghĩa', 2),
  ('00000000-0000-4000-8000-000000001723'::uuid, 'en', 'Đọc hiểu Tiếng Anh', 3),
  ('00000000-0000-4000-8000-000000001731'::uuid, 'sci', 'Logic & Suy luận', 1),
  ('00000000-0000-4000-8000-000000001732'::uuid, 'sci', 'Phân tích số liệu', 2),
  ('00000000-0000-4000-8000-000000001733'::uuid, 'sci', 'Khoa học tự nhiên', 3)
) as topic (id, subject_code, name, sort_order)
join core.subjects as subject on subject.code = topic.subject_code
on conflict (id) do nothing;

-- 3 published shared-stimulus groups (GRP-VI-01, GRP-EN-01, GRP-SCI-01).
insert into core.question_groups (id, created_by, status)
values ('00000000-0000-4000-8000-000000300001', '00000000-0000-4000-8000-000000000004', 'published')
on conflict (id) do nothing;

insert into core.question_group_versions (id, group_id, version_no, version_status, title, content)
values (
  '00000000-0000-4000-8000-000000300101',
  '00000000-0000-4000-8000-000000300001',
  1,
  'published',
  'Vai trò của không gian xanh trong đô thị hiện đại',
  E'Trong quá trình mở rộng đô thị nhanh chóng, nhiều tuyến đường và khu dân cư mới được bê tông hóa để đáp ứng nhu cầu đi lại và nhà ở. Tuy nhiên, việc thu hẹp mảng xanh khiến nhiệt độ bề mặt vào mùa nóng tăng rõ rệt, tạo nên hiện tượng "đảo nhiệt đô thị". Khi công viên nhỏ, vườn cộng đồng và hàng cây ven đường được quy hoạch xen kẽ, bóng râm và quá trình thoát hơi nước của lá cây giúp hạ bớt cái nóng một cách tự nhiên.\n\nKhông chỉ mang lại lợi ích khí hậu, không gian xanh còn đóng vai trò như "điểm dừng" tinh thần cho cư dân. Những lối đi rợp bóng cây khuyến khích người dân đi bộ, trò chuyện và vận động nhẹ sau giờ làm việc. Nhiều khảo sát địa phương ghi nhận rằng cư dân sống gần công viên có xu hướng duy trì thói quen tập thể dục đều đặn hơn và cảm thấy gắn kết với khu phố hơn so với khu vực thiếu không gian công cộng. Dù vậy, để mảng xanh phát huy hiệu quả bền vững, chính quyền và cộng đồng cần phối hợp chăm sóc cây phù hợp thổ nhưỡng thay vì chỉ trồng theo phong trào.'
)
on conflict (id) do nothing;

insert into core.question_groups (id, created_by, status)
values ('00000000-0000-4000-8000-000000300002', '00000000-0000-4000-8000-000000000004', 'published')
on conflict (id) do nothing;

insert into core.question_group_versions (id, group_id, version_no, version_status, title, content)
values (
  '00000000-0000-4000-8000-000000300102',
  '00000000-0000-4000-8000-000000300002',
  1,
  'published',
  'Rooftop Gardens in Dense Cities',
  E'As urban populations expand, many cities struggle to supply residents with fresh vegetables while reducing transportation emissions. One practical response is rooftop gardening, which turns unused concrete roofs into small productive farms. Because these gardens sit directly above the buildings they serve, herbs and leafy greens can be harvested and delivered to local kitchens within hours rather than traveling hundreds of kilometers.\n\nBeyond food supply, rooftop beds act as an extra insulating layer that absorbs solar heat during summer afternoons. Lower roof temperatures reduce the workload of air-conditioning units inside offices and apartments. Nevertheless, engineers emphasize that not every building is ready for a garden overnight. Before installing soil containers and irrigation pipes, owners must confirm that the roof structure can safely carry the additional weight when the soil is fully soaked with rainwater.'
)
on conflict (id) do nothing;

insert into core.question_groups (id, created_by, status)
values ('00000000-0000-4000-8000-000000300003', '00000000-0000-4000-8000-000000000004', 'published')
on conflict (id) do nothing;

insert into core.question_group_versions (id, group_id, version_no, version_status, title, content)
values (
  '00000000-0000-4000-8000-000000300103',
  '00000000-0000-4000-8000-000000300003',
  1,
  'published',
  'Số liệu vận hành trạm điện mặt trời thí điểm (4 tháng đầu năm)',
  E'Bảng dưới đây tổng hợp sản lượng điện mặt trời phát được, lượng điện tự dùng tại trạm và lượng điện phát lên lưới của một trạm thí điểm giả lập trong 4 tháng đầu năm (đơn vị: MWh). Biết rằng ở mỗi tháng: Phát lên lưới = Sản lượng phát - Tự dùng tại trạm.\n\nBảng: Sản lượng điện trạm thí điểm (MWh)\n| Tháng | Sản lượng phát (MWh) | Tự dùng tại trạm (MWh) | Phát lên lưới (MWh) |\n| --- | --- | --- | --- |\n| Tháng 1 | 120 | 18 | 102 |\n| Tháng 2 | 150 | 20 | 130 |\n| Tháng 3 | 180 | 24 | 156 |\n| Tháng 4 | 200 | 25 | 175 |'
)
on conflict (id) do nothing;

-- 36 original synthetic questions (24 standalone + 12 grouped), each published
-- through api.publish_question so every T029 invariant is enforced.
do $$
begin
  -- VACT-VI-01 (vi, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301001'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301001'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302001'::uuid,
      '00000000-0000-4000-8000-000000301001'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Trong câu "Ánh nắng ban mai nhẹ nhàng ôm lấy hàng cây ven đường", biện pháp tu từ nào được sử dụng nổi bật nhất?',
      'easy',
      'Cụm từ "nhẹ nhàng ôm lấy" gán hành động của con người cho "ánh nắng ban mai", do đó biện pháp tu từ nổi bật là nhân hóa.',
      'Chú ý động từ chỉ hành động của con người được gán cho "ánh nắng".',
      45
    from core.subjects as s
    where s.code = 'vi';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303011'::uuid, '00000000-0000-4000-8000-000000302001'::uuid, 'So sánh', 1),
      ('00000000-0000-4000-8000-000000303012'::uuid, '00000000-0000-4000-8000-000000302001'::uuid, 'Nhân hóa', 2),
      ('00000000-0000-4000-8000-000000303013'::uuid, '00000000-0000-4000-8000-000000302001'::uuid, 'Nói quá', 3),
      ('00000000-0000-4000-8000-000000303014'::uuid, '00000000-0000-4000-8000-000000302001'::uuid, 'Điệp ngữ', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302001'::uuid, '00000000-0000-4000-8000-000000303012'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302001'::uuid, '00000000-0000-4000-8000-000000001712'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301001'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-VI-02 (vi, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301002'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301002'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302002'::uuid,
      '00000000-0000-4000-8000-000000301002'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Từ nào sau đây được viết ĐÚNG chính tả tiếng Việt?',
      'easy',
      'Từ viết đúng chính tả theo từ điển tiếng Việt là "chỉn chu", mang nghĩa cẩn thận, chu đáo và tươm tất.',
      'Từ láy chỉ sự gọn gàng, cẩn thận, không có phụ âm cuối "-nh".',
      40
    from core.subjects as s
    where s.code = 'vi';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303021'::uuid, '00000000-0000-4000-8000-000000302002'::uuid, 'Chính chu', 1),
      ('00000000-0000-4000-8000-000000303022'::uuid, '00000000-0000-4000-8000-000000302002'::uuid, 'Chỉn chu', 2),
      ('00000000-0000-4000-8000-000000303023'::uuid, '00000000-0000-4000-8000-000000302002'::uuid, 'Chỉnh chu', 3),
      ('00000000-0000-4000-8000-000000303024'::uuid, '00000000-0000-4000-8000-000000302002'::uuid, 'Chĩn chu', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302002'::uuid, '00000000-0000-4000-8000-000000303022'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302002'::uuid, '00000000-0000-4000-8000-000000001712'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301002'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-VI-03 (vi, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301003'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301003'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302003'::uuid,
      '00000000-0000-4000-8000-000000301003'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Câu nào sau đây mắc lỗi thiếu chủ ngữ?',
      'medium',
      'Trong câu "Qua chuyến thực tế tại nhà máy đã giúp sinh viên hiểu rõ hơn quy trình sản xuất.", cụm "Qua chuyến thực tế tại nhà máy" là trạng ngữ, còn "đã giúp sinh viên hiểu rõ hơn quy trình sản xuất" là vị ngữ; câu bị thiếu chủ ngữ.',
      'Tìm câu biến cả cụm danh từ đầu câu thành trạng ngữ nhờ giới từ "Qua" nhưng vẫn giữ động từ "đã giúp" phía sau.',
      60
    from core.subjects as s
    where s.code = 'vi';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303031'::uuid, '00000000-0000-4000-8000-000000302003'::uuid, 'Qua chuyến thực tế tại nhà máy, sinh viên hiểu rõ hơn quy trình sản xuất.', 1),
      ('00000000-0000-4000-8000-000000303032'::uuid, '00000000-0000-4000-8000-000000302003'::uuid, 'Chuyến thực tế tại nhà máy giúp sinh viên hiểu rõ hơn quy trình sản xuất.', 2),
      ('00000000-0000-4000-8000-000000303033'::uuid, '00000000-0000-4000-8000-000000302003'::uuid, 'Qua chuyến thực tế tại nhà máy đã giúp sinh viên hiểu rõ hơn quy trình sản xuất.', 3),
      ('00000000-0000-4000-8000-000000303034'::uuid, '00000000-0000-4000-8000-000000302003'::uuid, 'Sinh viên hiểu rõ hơn quy trình sản xuất sau chuyến thực tế tại nhà máy.', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302003'::uuid, '00000000-0000-4000-8000-000000303033'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302003'::uuid, '00000000-0000-4000-8000-000000001713'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301003'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-VI-04 (vi, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301004'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301004'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302004'::uuid,
      '00000000-0000-4000-8000-000000301004'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Từ "chân" trong cụm từ nào dưới đây được dùng theo nghĩa gốc?',
      'medium',
      '"Chân vận động viên" chỉ bộ phận cơ thể người (nghĩa gốc). Các cụm "chân bàn", "chân núi", "chân trời" đều dùng theo nghĩa chuyển.',
      'Nghĩa gốc của "chân" là bộ phận cơ thể người hoặc động vật dùng để đi, đứng.',
      50
    from core.subjects as s
    where s.code = 'vi';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303041'::uuid, '00000000-0000-4000-8000-000000302004'::uuid, 'Chân bàn bằng gỗ', 1),
      ('00000000-0000-4000-8000-000000303042'::uuid, '00000000-0000-4000-8000-000000302004'::uuid, 'Chân núi phủ sương', 2),
      ('00000000-0000-4000-8000-000000303043'::uuid, '00000000-0000-4000-8000-000000302004'::uuid, 'Chân trời tím ngắt', 3),
      ('00000000-0000-4000-8000-000000303044'::uuid, '00000000-0000-4000-8000-000000302004'::uuid, 'Chân vận động viên bị mỏi', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302004'::uuid, '00000000-0000-4000-8000-000000303044'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302004'::uuid, '00000000-0000-4000-8000-000000001712'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301004'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-VI-05 (vi, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301005'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301005'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302005'::uuid,
      '00000000-0000-4000-8000-000000301005'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Trong câu "Tuy thiết bị phòng thí nghiệm còn hạn chế, nhóm nghiên cứu vẫn hoàn thành báo cáo đúng tiến độ", quan hệ giữa hai vế câu là gì?',
      'hard',
      'Cặp quan hệ từ "Tuy ... vẫn ..." biểu thị sự đối lập giữa điều kiện bất lợi ở vế đầu và kết quả tích cực ở vế sau, tức quan hệ tương phản (nhượng bộ).',
      'Quan sát cặp quan hệ từ "Tuy ... vẫn ...".',
      65
    from core.subjects as s
    where s.code = 'vi';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303051'::uuid, '00000000-0000-4000-8000-000000302005'::uuid, 'Quan hệ tương phản (nhượng bộ)', 1),
      ('00000000-0000-4000-8000-000000303052'::uuid, '00000000-0000-4000-8000-000000302005'::uuid, 'Quan hệ nguyên nhân – kết quả', 2),
      ('00000000-0000-4000-8000-000000303053'::uuid, '00000000-0000-4000-8000-000000302005'::uuid, 'Quan hệ điều kiện – giả thiết', 3),
      ('00000000-0000-4000-8000-000000303054'::uuid, '00000000-0000-4000-8000-000000302005'::uuid, 'Quan hệ tăng tiến', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302005'::uuid, '00000000-0000-4000-8000-000000303051'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302005'::uuid, '00000000-0000-4000-8000-000000001713'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301005'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-VI-06 (vi, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301006'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301006'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302006'::uuid,
      '00000000-0000-4000-8000-000000301006'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Đọc câu sau: "Thói quen đọc sách chậm rãi giúp ta không chỉ thu nhận thông tin mà còn rèn luyện khả năng suy ngẫm sâu." Cụm từ "không chỉ ... mà còn" tạo nên sắc thái lập luận nào?',
      'hard',
      'Cặp quan hệ từ "không chỉ ... mà còn" khẳng định cả hai lợi ích nhưng đặt trọng tâm tăng tiến vào vế sau ("rèn luyện khả năng suy ngẫm sâu").',
      'Cặp "không chỉ ... mà còn" dùng để liệt kê tăng tiến.',
      70
    from core.subjects as s
    where s.code = 'vi';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303061'::uuid, '00000000-0000-4000-8000-000000302006'::uuid, 'Loại trừ hoàn toàn lợi ích thứ nhất', 1),
      ('00000000-0000-4000-8000-000000303062'::uuid, '00000000-0000-4000-8000-000000302006'::uuid, 'Bổ sung và nhấn mạnh lợi ích cao hơn ở vế sau', 2),
      ('00000000-0000-4000-8000-000000303063'::uuid, '00000000-0000-4000-8000-000000302006'::uuid, 'So sánh ngang bằng giữa hai hành động', 3),
      ('00000000-0000-4000-8000-000000303064'::uuid, '00000000-0000-4000-8000-000000302006'::uuid, 'Đưa ra giả thiết chưa xảy ra', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302006'::uuid, '00000000-0000-4000-8000-000000303062'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302006'::uuid, '00000000-0000-4000-8000-000000001711'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301006'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-EN-01 (en, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301007'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301007'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302007'::uuid,
      '00000000-0000-4000-8000-000000301007'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Choose the best answer: Lan ___ to the community library every Saturday morning.',
      'easy',
      'Thì hiện tại đơn với chủ ngữ số ít "Lan" yêu cầu động từ thêm "-es": "goes".',
      'Cụm "every Saturday morning" chỉ thói quen lặp lại ở hiện tại đơn; chủ ngữ "Lan" là ngôi thứ ba số ít.',
      35
    from core.subjects as s
    where s.code = 'en';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303071'::uuid, '00000000-0000-4000-8000-000000302007'::uuid, 'go', 1),
      ('00000000-0000-4000-8000-000000303072'::uuid, '00000000-0000-4000-8000-000000302007'::uuid, 'going', 2),
      ('00000000-0000-4000-8000-000000303073'::uuid, '00000000-0000-4000-8000-000000302007'::uuid, 'goes', 3),
      ('00000000-0000-4000-8000-000000303074'::uuid, '00000000-0000-4000-8000-000000302007'::uuid, 'gone', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302007'::uuid, '00000000-0000-4000-8000-000000303073'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302007'::uuid, '00000000-0000-4000-8000-000000001721'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301007'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-EN-02 (en, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301008'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301008'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302008'::uuid,
      '00000000-0000-4000-8000-000000301008'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Choose the word CLOSEST in meaning to the capitalized word: The workshop helped students IMPROVE their presentation skills.',
      'easy',
      '"enhance" đồng nghĩa với "improve" (cải thiện, nâng cao chất lượng). Các từ còn lại lần lượt có nghĩa là phớt lờ, thay thế và hủy bỏ.',
      '"improve" nghĩa là cải thiện, nâng cao.',
      40
    from core.subjects as s
    where s.code = 'en';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303081'::uuid, '00000000-0000-4000-8000-000000302008'::uuid, 'enhance', 1),
      ('00000000-0000-4000-8000-000000303082'::uuid, '00000000-0000-4000-8000-000000302008'::uuid, 'ignore', 2),
      ('00000000-0000-4000-8000-000000303083'::uuid, '00000000-0000-4000-8000-000000302008'::uuid, 'replace', 3),
      ('00000000-0000-4000-8000-000000303084'::uuid, '00000000-0000-4000-8000-000000302008'::uuid, 'cancel', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302008'::uuid, '00000000-0000-4000-8000-000000303081'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302008'::uuid, '00000000-0000-4000-8000-000000001722'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301008'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-EN-03 (en, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301009'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301009'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302009'::uuid,
      '00000000-0000-4000-8000-000000301009'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Choose the best answer: If the team ___ earlier, they would not have missed the opening session.',
      'medium',
      'Câu điều kiện loại 3 diễn tả giả thiết trái với quá khứ: If + S + had + V3/ed, S + would (not) have + V3/ed. Do đó đáp án đúng là "had arrived".',
      'Mệnh đề chính có "would not have missed" — dấu hiệu câu điều kiện loại 3.',
      55
    from core.subjects as s
    where s.code = 'en';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303091'::uuid, '00000000-0000-4000-8000-000000302009'::uuid, 'arrives', 1),
      ('00000000-0000-4000-8000-000000303092'::uuid, '00000000-0000-4000-8000-000000302009'::uuid, 'arrived', 2),
      ('00000000-0000-4000-8000-000000303093'::uuid, '00000000-0000-4000-8000-000000302009'::uuid, 'had arrived', 3),
      ('00000000-0000-4000-8000-000000303094'::uuid, '00000000-0000-4000-8000-000000302009'::uuid, 'has arrived', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302009'::uuid, '00000000-0000-4000-8000-000000303093'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302009'::uuid, '00000000-0000-4000-8000-000000001721'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301009'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-EN-04 (en, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301010'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301010'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302010'::uuid,
      '00000000-0000-4000-8000-000000301010'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Identify the bracketed part that needs correction: Neither the manager nor the assistants [has] submitted [their] weekly report [before] [the] deadline.',
      'medium',
      'Trong "Neither the manager nor the assistants", danh từ gần động từ là số nhiều "the assistants", vì vậy động từ phải chia là "have" thay vì "has".',
      'Với cấu trúc "Neither A nor B", động từ hòa hợp với danh từ gần nó nhất (B).',
      60
    from core.subjects as s
    where s.code = 'en';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303101'::uuid, '00000000-0000-4000-8000-000000302010'::uuid, 'has', 1),
      ('00000000-0000-4000-8000-000000303102'::uuid, '00000000-0000-4000-8000-000000302010'::uuid, 'their', 2),
      ('00000000-0000-4000-8000-000000303103'::uuid, '00000000-0000-4000-8000-000000302010'::uuid, 'before', 3),
      ('00000000-0000-4000-8000-000000303104'::uuid, '00000000-0000-4000-8000-000000302010'::uuid, 'the', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302010'::uuid, '00000000-0000-4000-8000-000000303101'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302010'::uuid, '00000000-0000-4000-8000-000000001721'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301010'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-EN-05 (en, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301011'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301011'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302011'::uuid,
      '00000000-0000-4000-8000-000000301011'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Choose the best answer: ___ its modest budget, the rural school built a well-equipped science corner for students.',
      'hard',
      '"Despite" đi với danh từ hoặc cụm danh từ để diễn tả ý nhượng bộ (mặc dù ngân sách khiêm tốn). "Although", "Because" và "Unless" đều cần một mệnh đề có chủ ngữ và động từ.',
      'Phía sau chỗ trống là một cụm danh từ ("its modest budget"), không phải mệnh đề.',
      55
    from core.subjects as s
    where s.code = 'en';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303111'::uuid, '00000000-0000-4000-8000-000000302011'::uuid, 'Although', 1),
      ('00000000-0000-4000-8000-000000303112'::uuid, '00000000-0000-4000-8000-000000302011'::uuid, 'Because', 2),
      ('00000000-0000-4000-8000-000000303113'::uuid, '00000000-0000-4000-8000-000000302011'::uuid, 'Unless', 3),
      ('00000000-0000-4000-8000-000000303114'::uuid, '00000000-0000-4000-8000-000000302011'::uuid, 'Despite', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302011'::uuid, '00000000-0000-4000-8000-000000303114'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302011'::uuid, '00000000-0000-4000-8000-000000001721'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301011'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-EN-06 (en, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301012'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301012'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302012'::uuid,
      '00000000-0000-4000-8000-000000301012'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Choose the sentence that is CLOSEST in meaning to: "Not until the survey closed did the researchers release the preliminary findings."',
      'hard',
      'Câu gốc có nghĩa: mãi đến khi cuộc khảo sát kết thúc, các nhà nghiên cứu mới công bố kết quả sơ bộ — trùng nghĩa với "The researchers waited until the survey closed to release the preliminary findings."',
      'Cấu trúc đảo ngữ "Not until X did S + V" có nghĩa là chỉ sau khi X xảy ra thì S mới làm V.',
      75
    from core.subjects as s
    where s.code = 'en';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303121'::uuid, '00000000-0000-4000-8000-000000302012'::uuid, 'The researchers released the preliminary findings before the survey closed.', 1),
      ('00000000-0000-4000-8000-000000303122'::uuid, '00000000-0000-4000-8000-000000302012'::uuid, 'The researchers waited until the survey closed to release the preliminary findings.', 2),
      ('00000000-0000-4000-8000-000000303123'::uuid, '00000000-0000-4000-8000-000000302012'::uuid, 'The survey closed because the researchers released the preliminary findings.', 3),
      ('00000000-0000-4000-8000-000000303124'::uuid, '00000000-0000-4000-8000-000000302012'::uuid, 'The researchers refused to release any findings after the survey closed.', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302012'::uuid, '00000000-0000-4000-8000-000000303122'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302012'::uuid, '00000000-0000-4000-8000-000000001721'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301012'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-MATH-01 (math, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301013'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301013'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302013'::uuid,
      '00000000-0000-4000-8000-000000301013'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Trong mặt phẳng $Oxy$, khoảng cách từ điểm $M(1; 2)$ đến đường thẳng $d: 3x - 4y + 10 = 0$ bằng bao nhiêu?',
      'easy',
      E'Ta có $d(M, d) = \\dfrac{|3 \\cdot 1 - 4 \\cdot 2 + 10|}{\\sqrt{3^2 + (-4)^2}} = \\dfrac{|5|}{5} = 1$.',
      E'Áp dụng công thức $d(M, d) = \\dfrac{|ax_0 + by_0 + c|}{\\sqrt{a^2 + b^2}}$.',
      50
    from core.subjects as s
    where s.code = 'math';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303131'::uuid, '00000000-0000-4000-8000-000000302013'::uuid, '$0$', 1),
      ('00000000-0000-4000-8000-000000303132'::uuid, '00000000-0000-4000-8000-000000302013'::uuid, '$1$', 2),
      ('00000000-0000-4000-8000-000000303133'::uuid, '00000000-0000-4000-8000-000000302013'::uuid, '$2$', 3),
      ('00000000-0000-4000-8000-000000303134'::uuid, '00000000-0000-4000-8000-000000302013'::uuid, '$5$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302013'::uuid, '00000000-0000-4000-8000-000000303132'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302013'::uuid, '00000000-0000-4000-8000-000000001702'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301013'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-MATH-02 (math, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301014'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301014'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302014'::uuid,
      '00000000-0000-4000-8000-000000301014'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Nghiệm của phương trình $2^{x - 1} = 16$ là:',
      'easy',
      E'Vì $16 = 2^4$, phương trình tương đương $2^{x - 1} = 2^4 \\Leftrightarrow x - 1 = 4 \\Leftrightarrow x = 5$.',
      'Viết $16$ dưới dạng lũy thừa cơ số $2$.',
      40
    from core.subjects as s
    where s.code = 'math';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303141'::uuid, '00000000-0000-4000-8000-000000302014'::uuid, '$x = 3$', 1),
      ('00000000-0000-4000-8000-000000303142'::uuid, '00000000-0000-4000-8000-000000302014'::uuid, '$x = 4$', 2),
      ('00000000-0000-4000-8000-000000303143'::uuid, '00000000-0000-4000-8000-000000302014'::uuid, '$x = 5$', 3),
      ('00000000-0000-4000-8000-000000303144'::uuid, '00000000-0000-4000-8000-000000302014'::uuid, '$x = 6$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302014'::uuid, '00000000-0000-4000-8000-000000303143'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302014'::uuid, '00000000-0000-4000-8000-000000001704'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301014'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-MATH-03 (math, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301015'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301015'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302015'::uuid,
      '00000000-0000-4000-8000-000000301015'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Trong mặt phẳng $Oxy$, đường tròn $(C): (x - 2)^2 + (y + 3)^2 = 25$ có tâm $I$ và bán kính $R$ là:',
      'medium',
      'Viết lại phương trình dưới dạng $(x - 2)^2 + (y - (-3))^2 = 5^2$, suy ra tâm $I(2; -3)$ và bán kính $R = 5$.',
      'Đối chiếu với phương trình chính tắc $(x - a)^2 + (y - b)^2 = R^2$.',
      45
    from core.subjects as s
    where s.code = 'math';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303151'::uuid, '00000000-0000-4000-8000-000000302015'::uuid, '$I(2; -3)$ và $R = 5$', 1),
      ('00000000-0000-4000-8000-000000303152'::uuid, '00000000-0000-4000-8000-000000302015'::uuid, '$I(-2; 3)$ và $R = 5$', 2),
      ('00000000-0000-4000-8000-000000303153'::uuid, '00000000-0000-4000-8000-000000302015'::uuid, '$I(2; -3)$ và $R = 25$', 3),
      ('00000000-0000-4000-8000-000000303154'::uuid, '00000000-0000-4000-8000-000000302015'::uuid, '$I(-2; 3)$ và $R = 25$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302015'::uuid, '00000000-0000-4000-8000-000000303151'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302015'::uuid, '00000000-0000-4000-8000-000000001703'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301015'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-MATH-04 (math, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301016'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301016'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302016'::uuid,
      '00000000-0000-4000-8000-000000301016'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Một hộp có $4$ viên bi xanh và $6$ viên bi đỏ cùng kích thước. Lấy ngẫu nhiên lần lượt $2$ viên bi không hoàn lại. Xác suất để cả $2$ viên bi đều màu xanh là:',
      'medium',
      E'Xác suất lấy viên thứ nhất màu xanh là $\\dfrac{4}{10}$; khi đó còn $3$ bi xanh trong $9$ bi nên xác suất viên thứ hai xanh là $\\dfrac{3}{9}$. Kết quả: $\\dfrac{4}{10} \\cdot \\dfrac{3}{9} = \\dfrac{12}{90} = \\dfrac{2}{15}$.',
      'Dùng quy tắc nhân xác suất: lần thứ nhất còn $10$ bi, lần thứ hai còn $9$ bi.',
      75
    from core.subjects as s
    where s.code = 'math';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303161'::uuid, '00000000-0000-4000-8000-000000302016'::uuid, E'$\\dfrac{4}{25}$', 1),
      ('00000000-0000-4000-8000-000000303162'::uuid, '00000000-0000-4000-8000-000000302016'::uuid, E'$\\dfrac{1}{5}$', 2),
      ('00000000-0000-4000-8000-000000303163'::uuid, '00000000-0000-4000-8000-000000302016'::uuid, E'$\\dfrac{4}{15}$', 3),
      ('00000000-0000-4000-8000-000000303164'::uuid, '00000000-0000-4000-8000-000000302016'::uuid, E'$\\dfrac{2}{15}$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302016'::uuid, '00000000-0000-4000-8000-000000303164'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302016'::uuid, '00000000-0000-4000-8000-000000001705'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301016'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-MATH-05 (math, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301017'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301017'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302017'::uuid,
      '00000000-0000-4000-8000-000000301017'::uuid,
      1,
      'draft',
      s.id,
      null,
      E'Giá trị của biểu thức $P = \\log_2 12 + \\log_2 \\dfrac{4}{3}$ bằng:',
      'hard',
      E'Ta có $P = \\log_2 \\left(12 \\cdot \\dfrac{4}{3}\\right) = \\log_2 16 = \\log_2 (2^4) = 4$.',
      E'Sử dụng công thức tổng logarit cùng cơ số: $\\log_a b + \\log_a c = \\log_a (bc)$.',
      65
    from core.subjects as s
    where s.code = 'math';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303171'::uuid, '00000000-0000-4000-8000-000000302017'::uuid, '$3$', 1),
      ('00000000-0000-4000-8000-000000303172'::uuid, '00000000-0000-4000-8000-000000302017'::uuid, '$4$', 2),
      ('00000000-0000-4000-8000-000000303173'::uuid, '00000000-0000-4000-8000-000000302017'::uuid, '$6$', 3),
      ('00000000-0000-4000-8000-000000303174'::uuid, '00000000-0000-4000-8000-000000302017'::uuid, '$8$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302017'::uuid, '00000000-0000-4000-8000-000000303172'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302017'::uuid, '00000000-0000-4000-8000-000000001704'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301017'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-MATH-06 (math, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301018'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301018'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302018'::uuid,
      '00000000-0000-4000-8000-000000301018'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Trong mặt phẳng $Oxy$, cho hai điểm $A(1; 3)$ và $B(5; 1)$. Phương trình đường trung trực của đoạn thẳng $AB$ là:',
      'hard',
      E'Trung điểm $M(3; 2)$ và $\\overrightarrow{AB} = (4; -2) = 2(2; -1)$, chọn vectơ pháp tuyến $\\vec{n} = (2; -1)$. Phương trình: $2(x - 3) - 1(y - 2) = 0 \\Leftrightarrow 2x - y - 4 = 0$.',
      E'Đường trung trực đi qua trung điểm $M$ của $AB$ và nhận $\\overrightarrow{AB}$ làm vectơ pháp tuyến.',
      90
    from core.subjects as s
    where s.code = 'math';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303181'::uuid, '00000000-0000-4000-8000-000000302018'::uuid, '$x + 2y - 7 = 0$', 1),
      ('00000000-0000-4000-8000-000000303182'::uuid, '00000000-0000-4000-8000-000000302018'::uuid, '$2x - y + 4 = 0$', 2),
      ('00000000-0000-4000-8000-000000303183'::uuid, '00000000-0000-4000-8000-000000302018'::uuid, '$2x - y - 4 = 0$', 3),
      ('00000000-0000-4000-8000-000000303184'::uuid, '00000000-0000-4000-8000-000000302018'::uuid, '$2x + y - 8 = 0$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302018'::uuid, '00000000-0000-4000-8000-000000303183'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302018'::uuid, '00000000-0000-4000-8000-000000001701'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301018'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-SCI-01 (sci, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301019'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301019'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302019'::uuid,
      '00000000-0000-4000-8000-000000301019'::uuid,
      1,
      'draft',
      s.id,
      null,
      E'Một vật có khối lượng $m = 2\\,\\text{kg}$ chuyển động thẳng đều với vận tốc $v = 3\\,\\text{m/s}$. Động năng của vật là:',
      'easy',
      E'Thay số vào công thức: $W_d = \\dfrac{1}{2} \\cdot 2 \\cdot 3^2 = 9\\,\\text{J}$.',
      E'Dùng công thức động năng $W_d = \\dfrac{1}{2} m v^2$.',
      40
    from core.subjects as s
    where s.code = 'sci';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303191'::uuid, '00000000-0000-4000-8000-000000302019'::uuid, E'$6\\,\\text{J}$', 1),
      ('00000000-0000-4000-8000-000000303192'::uuid, '00000000-0000-4000-8000-000000302019'::uuid, E'$9\\,\\text{J}$', 2),
      ('00000000-0000-4000-8000-000000303193'::uuid, '00000000-0000-4000-8000-000000302019'::uuid, E'$12\\,\\text{J}$', 3),
      ('00000000-0000-4000-8000-000000303194'::uuid, '00000000-0000-4000-8000-000000302019'::uuid, E'$18\\,\\text{J}$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302019'::uuid, '00000000-0000-4000-8000-000000303192'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302019'::uuid, '00000000-0000-4000-8000-000000001733'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301019'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-SCI-02 (sci, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301020'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301020'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302020'::uuid,
      '00000000-0000-4000-8000-000000301020'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Doanh thu tháng 5 của một hiệu sách tăng từ $200$ triệu đồng (tháng 4) lên $250$ triệu đồng. Tỷ lệ phần trăm tăng thêm là:',
      'easy',
      E'Phần tăng là $250 - 200 = 50$ triệu đồng. Tỷ lệ tăng là $\\dfrac{50}{200} \\times 100\\% = 25\\%$.',
      'Chia phần tăng thêm cho doanh thu ban đầu (tháng 4).',
      45
    from core.subjects as s
    where s.code = 'sci';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303201'::uuid, '00000000-0000-4000-8000-000000302020'::uuid, E'$20\\%$', 1),
      ('00000000-0000-4000-8000-000000303202'::uuid, '00000000-0000-4000-8000-000000302020'::uuid, E'$22{,}5\\%$', 2),
      ('00000000-0000-4000-8000-000000303203'::uuid, '00000000-0000-4000-8000-000000302020'::uuid, E'$25\\%$', 3),
      ('00000000-0000-4000-8000-000000303204'::uuid, '00000000-0000-4000-8000-000000302020'::uuid, E'$50\\%$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302020'::uuid, '00000000-0000-4000-8000-000000303203'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302020'::uuid, '00000000-0000-4000-8000-000000001732'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301020'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-SCI-03 (sci, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301021'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301021'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302021'::uuid,
      '00000000-0000-4000-8000-000000301021'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Cho mệnh đề đúng: "Mọi sinh viên đạt học bổng đều có điểm trung bình từ $3{,}6$ trở lên." Biết Minh không đạt học bổng. Kết luận nào sau đây CHẮC CHẮN đúng?',
      'medium',
      E'Điểm trung bình $\\ge 3{,}6$ chỉ là điều kiện cần để đạt học bổng. Minh có thể vẫn đạt $\\ge 3{,}6$ nhưng thiếu điều kiện khác, hoặc dưới $3{,}6$. Do đó không thể kết luận chắc chắn.',
      E'Cẩn thận với ngụy biện phủ định tiền đề: từ $A \\Rightarrow B$ và $\\neg A$, ta không suy ra được $\\neg B$.',
      65
    from core.subjects as s
    where s.code = 'sci';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303211'::uuid, '00000000-0000-4000-8000-000000302021'::uuid, 'Minh chắc chắn có điểm trung bình dưới $3{,}6$.', 1),
      ('00000000-0000-4000-8000-000000303212'::uuid, '00000000-0000-4000-8000-000000302021'::uuid, 'Minh có điểm trung bình đúng bằng $3{,}6$.', 2),
      ('00000000-0000-4000-8000-000000303213'::uuid, '00000000-0000-4000-8000-000000302021'::uuid, 'Minh không đủ tín chỉ tối thiểu.', 3),
      ('00000000-0000-4000-8000-000000303214'::uuid, '00000000-0000-4000-8000-000000302021'::uuid, 'Không thể kết luận chắc chắn về điểm trung bình của Minh.', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302021'::uuid, '00000000-0000-4000-8000-000000303214'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302021'::uuid, '00000000-0000-4000-8000-000000001731'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301021'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-SCI-04 (sci, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301022'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301022'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302022'::uuid,
      '00000000-0000-4000-8000-000000301022'::uuid,
      1,
      'draft',
      s.id,
      null,
      E'Hai điện trở $R_1 = 6\\,\\Omega$ và $R_2 = 12\\,\\Omega$ được mắc song song vào một nguồn điện. Điện trở tương đương của đoạn mạch này bằng:',
      'medium',
      E'Ta có $\\dfrac{1}{R_{td}} = \\dfrac{1}{6} + \\dfrac{1}{12} = \\dfrac{3}{12} = \\dfrac{1}{4}$, suy ra $R_{td} = 4\\,\\Omega$.',
      E'Dùng công thức mắc song song: $\\dfrac{1}{R_{td}} = \\dfrac{1}{R_1} + \\dfrac{1}{R_2}$.',
      55
    from core.subjects as s
    where s.code = 'sci';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303221'::uuid, '00000000-0000-4000-8000-000000302022'::uuid, E'$4\\,\\Omega$', 1),
      ('00000000-0000-4000-8000-000000303222'::uuid, '00000000-0000-4000-8000-000000302022'::uuid, E'$6\\,\\Omega$', 2),
      ('00000000-0000-4000-8000-000000303223'::uuid, '00000000-0000-4000-8000-000000302022'::uuid, E'$9\\,\\Omega$', 3),
      ('00000000-0000-4000-8000-000000303224'::uuid, '00000000-0000-4000-8000-000000302022'::uuid, E'$18\\,\\Omega$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302022'::uuid, '00000000-0000-4000-8000-000000303221'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302022'::uuid, '00000000-0000-4000-8000-000000001733'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301022'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-SCI-05 (sci, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301023'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301023'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302023'::uuid,
      '00000000-0000-4000-8000-000000301023'::uuid,
      1,
      'draft',
      s.id,
      null,
      'Bốn bạn An, Bình, Chi, Dũng xếp thành một hàng ngang từ trái sang phải (vị trí $1$ đến $4$). Biết rằng: An không đứng ở vị trí $1$ cũng không ở vị trí $4$; Chi đứng ngay bên trái Bình; Dũng đứng ở vị trí $4$. Ai đứng ở vị trí $1$?',
      'hard',
      'Vì Dũng ở vị trí $4$, ba bạn còn lại xếp vào vị trí $1, 2, 3$. An không ở vị trí $1$ nên chỉ có thể ở $2$ hoặc $3$. Nếu An ở $2$, hai vị trí còn lại ($1$ và $3$) không liền nhau nên không xếp được cặp (Chi, Bình). Do đó An ở vị trí $3$, Chi ở vị trí $1$ và Bình ở vị trí $2$.',
      'Cặp (Chi, Bình) phải chiếm hai vị trí liền nhau trong ba vị trí $1, 2, 3$.',
      85
    from core.subjects as s
    where s.code = 'sci';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303231'::uuid, '00000000-0000-4000-8000-000000302023'::uuid, 'Chi', 1),
      ('00000000-0000-4000-8000-000000303232'::uuid, '00000000-0000-4000-8000-000000302023'::uuid, 'Bình', 2),
      ('00000000-0000-4000-8000-000000303233'::uuid, '00000000-0000-4000-8000-000000302023'::uuid, 'An', 3),
      ('00000000-0000-4000-8000-000000303234'::uuid, '00000000-0000-4000-8000-000000302023'::uuid, 'Không xác định được', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302023'::uuid, '00000000-0000-4000-8000-000000303231'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302023'::uuid, '00000000-0000-4000-8000-000000001731'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301023'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-SCI-06 (sci, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301024'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301024'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302024'::uuid,
      '00000000-0000-4000-8000-000000301024'::uuid,
      1,
      'draft',
      s.id,
      null,
      E'Cần thêm bao nhiêu gam nước tinh khiết vào $200\\,\\text{g}$ dung dịch đường nồng độ $20\\%$ để thu được dung dịch mới có nồng độ đường là $10\\%$?',
      'hard',
      E'Khối lượng đường ban đầu là $200 \\cdot 20\\% = 40\\,\\text{g}$. Để dung dịch mới có nồng độ $10\\%$, tổng khối lượng dung dịch phải là $\\dfrac{40}{0{,}10} = 400\\,\\text{g}$. Vậy lượng nước cần thêm là $400 - 200 = 200\\,\\text{g}$.',
      'Khối lượng đường không đổi khi chỉ thêm nước tinh khiết.',
      80
    from core.subjects as s
    where s.code = 'sci';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303241'::uuid, '00000000-0000-4000-8000-000000302024'::uuid, E'$100\\,\\text{g}$', 1),
      ('00000000-0000-4000-8000-000000303242'::uuid, '00000000-0000-4000-8000-000000302024'::uuid, E'$150\\,\\text{g}$', 2),
      ('00000000-0000-4000-8000-000000303243'::uuid, '00000000-0000-4000-8000-000000302024'::uuid, E'$200\\,\\text{g}$', 3),
      ('00000000-0000-4000-8000-000000303244'::uuid, '00000000-0000-4000-8000-000000302024'::uuid, E'$400\\,\\text{g}$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302024'::uuid, '00000000-0000-4000-8000-000000303243'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302024'::uuid, '00000000-0000-4000-8000-000000001732'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301024'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-VI-G1-01 (vi, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301025'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301025'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302025'::uuid,
      '00000000-0000-4000-8000-000000301025'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300101'::uuid,
      'Theo đoạn văn, nguyên nhân trực tiếp khiến hiện tượng "đảo nhiệt đô thị" xuất hiện rõ rệt vào mùa nóng là gì?',
      'easy',
      'Đoạn 1 nêu rõ việc bê tông hóa và thu hẹp mảng xanh khiến nhiệt độ bề mặt vào mùa nóng tăng rõ rệt, tạo nên hiện tượng "đảo nhiệt đô thị".',
      'Đọc kỹ hai câu đầu của đoạn thứ nhất.',
      50
    from core.subjects as s
    where s.code = 'vi';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303251'::uuid, '00000000-0000-4000-8000-000000302025'::uuid, 'Cư dân ít đi bộ trong khu phố', 1),
      ('00000000-0000-4000-8000-000000303252'::uuid, '00000000-0000-4000-8000-000000302025'::uuid, 'Việc thu hẹp mảng xanh và bê tông hóa đô thị', 2),
      ('00000000-0000-4000-8000-000000303253'::uuid, '00000000-0000-4000-8000-000000302025'::uuid, 'Sự thiếu hụt các khảo sát địa phương định kỳ', 3),
      ('00000000-0000-4000-8000-000000303254'::uuid, '00000000-0000-4000-8000-000000302025'::uuid, 'Cây xanh được trồng theo thổ nhưỡng địa phương', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302025'::uuid, '00000000-0000-4000-8000-000000303252'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302025'::uuid, '00000000-0000-4000-8000-000000001711'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301025'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-VI-G1-02 (vi, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301026'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301026'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302026'::uuid,
      '00000000-0000-4000-8000-000000301026'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300101'::uuid,
      'Hai yếu tố tự nhiên nào của cây xanh được tác giả nhắc đến giúp làm dịu nhiệt độ đô thị?',
      'easy',
      'Cuối đoạn 1 viết: "bóng râm và quá trình thoát hơi nước của lá cây giúp hạ bớt cái nóng một cách tự nhiên."',
      'Tìm câu cuối cùng của đoạn thứ nhất.',
      45
    from core.subjects as s
    where s.code = 'vi';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303261'::uuid, '00000000-0000-4000-8000-000000302026'::uuid, 'Bóng râm và quá trình thoát hơi nước của lá cây', 1),
      ('00000000-0000-4000-8000-000000303262'::uuid, '00000000-0000-4000-8000-000000302026'::uuid, 'Chiều cao của cây và màu sắc của hoa', 2),
      ('00000000-0000-4000-8000-000000303263'::uuid, '00000000-0000-4000-8000-000000302026'::uuid, 'Độ sâu của rễ và tốc độ rụng lá', 3),
      ('00000000-0000-4000-8000-000000303264'::uuid, '00000000-0000-4000-8000-000000302026'::uuid, 'Mùi hương lá cây và lớp đất mặt', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302026'::uuid, '00000000-0000-4000-8000-000000303261'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302026'::uuid, '00000000-0000-4000-8000-000000001711'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301026'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-VI-G1-03 (vi, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301027'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301027'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302027'::uuid,
      '00000000-0000-4000-8000-000000301027'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300101'::uuid,
      'Cụm từ "điểm dừng" tinh thần trong đoạn hai nhấn mạnh ý nghĩa gì của không gian xanh?',
      'medium',
      'Các câu tiếp theo của đoạn 2 giải thích rõ vai trò thư giãn sau giờ làm, khuyến khích đi bộ, vận động nhẹ và gắn kết hàng xóm trong khu phố.',
      'Liên hệ các câu ngay sau cụm "điểm dừng" tinh thần.',
      60
    from core.subjects as s
    where s.code = 'vi';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303271'::uuid, '00000000-0000-4000-8000-000000302027'::uuid, 'Nơi trung chuyển xe buýt bắt buộc của khu dân cư', 1),
      ('00000000-0000-4000-8000-000000303272'::uuid, '00000000-0000-4000-8000-000000302027'::uuid, 'Nơi cấm mọi hoạt động giao tiếp để giữ yên tĩnh', 2),
      ('00000000-0000-4000-8000-000000303273'::uuid, '00000000-0000-4000-8000-000000302027'::uuid, 'Nơi cư dân thư giãn, vận động nhẹ và kết nối cộng đồng', 3),
      ('00000000-0000-4000-8000-000000303274'::uuid, '00000000-0000-4000-8000-000000302027'::uuid, 'Nơi thay thế hoàn toàn nhà ở cao tầng trong nội đô', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302027'::uuid, '00000000-0000-4000-8000-000000303273'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302027'::uuid, '00000000-0000-4000-8000-000000001711'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301027'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-VI-G1-04 (vi, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301028'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301028'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302028'::uuid,
      '00000000-0000-4000-8000-000000301028'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300101'::uuid,
      'Thông điệp chính ở câu kết của văn bản là gì?',
      'hard',
      'Câu kết cảnh báo việc trồng cây theo phong trào và nhấn mạnh cần sự phối hợp giữa chính quyền với cộng đồng để chăm sóc đúng thổ nhưỡng, đảm bảo hiệu quả bền vững.',
      'Chú ý từ khóa "phối hợp chăm sóc", "phù hợp thổ nhưỡng" và "chỉ trồng theo phong trào".',
      70
    from core.subjects as s
    where s.code = 'vi';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303281'::uuid, '00000000-0000-4000-8000-000000302028'::uuid, 'Chỉ cần tăng nhanh số lượng cây trồng càng nhiều càng tốt', 1),
      ('00000000-0000-4000-8000-000000303282'::uuid, '00000000-0000-4000-8000-000000302028'::uuid, 'Nên giao toàn bộ việc chăm sóc công viên cho một nhóm tình nguyện viên', 2),
      ('00000000-0000-4000-8000-000000303283'::uuid, '00000000-0000-4000-8000-000000302028'::uuid, 'Nên ưu tiên xây dựng bãi đỗ xe trước khi tính đến mảng xanh', 3),
      ('00000000-0000-4000-8000-000000303284'::uuid, '00000000-0000-4000-8000-000000302028'::uuid, 'Cần sự phối hợp chăm sóc lâu dài và chọn cây hợp thổ nhưỡng, tránh làm hình thức', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302028'::uuid, '00000000-0000-4000-8000-000000303284'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302028'::uuid, '00000000-0000-4000-8000-000000001711'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301028'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-EN-G1-01 (en, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301029'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301029'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302029'::uuid,
      '00000000-0000-4000-8000-000000301029'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300102'::uuid,
      'What is the main topic of the passage?',
      'easy',
      'Đoạn 1 nêu lợi ích cung cấp rau tươi và giảm phát thải vận chuyển; đoạn 2 nêu tác dụng cách nhiệt cùng yêu cầu kiểm tra kết cấu chịu lực của mái nhà.',
      'Combine the ideas from both paragraphs: advantages and engineering cautions.',
      50
    from core.subjects as s
    where s.code = 'en';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303291'::uuid, '00000000-0000-4000-8000-000000302029'::uuid, 'Why traditional countryside farming has disappeared', 1),
      ('00000000-0000-4000-8000-000000303292'::uuid, '00000000-0000-4000-8000-000000302029'::uuid, 'Benefits and structural requirements of urban rooftop gardens', 2),
      ('00000000-0000-4000-8000-000000303293'::uuid, '00000000-0000-4000-8000-000000302029'::uuid, 'How to build cheaper air-conditioning units for offices', 3),
      ('00000000-0000-4000-8000-000000303294'::uuid, '00000000-0000-4000-8000-000000302029'::uuid, 'Methods for transporting vegetables hundreds of kilometers', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302029'::uuid, '00000000-0000-4000-8000-000000303292'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302029'::uuid, '00000000-0000-4000-8000-000000001723'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301029'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-EN-G1-02 (en, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301030'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301030'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302030'::uuid,
      '00000000-0000-4000-8000-000000301030'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300102'::uuid,
      'According to paragraph 1, how does rooftop gardening reduce transportation needs?',
      'easy',
      'Đoạn 1 nêu rõ rau thơm và rau ăn lá được trồng ngay trên mái tòa nhà sử dụng chúng nên giao tới bếp ăn địa phương chỉ trong vài giờ.',
      'Look at the last sentence of paragraph 1.',
      45
    from core.subjects as s
    where s.code = 'en';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303301'::uuid, '00000000-0000-4000-8000-000000302030'::uuid, 'By replacing local kitchens with shipping hubs', 1),
      ('00000000-0000-4000-8000-000000303302'::uuid, '00000000-0000-4000-8000-000000302030'::uuid, 'By exporting surplus concrete to rural farms', 2),
      ('00000000-0000-4000-8000-000000303303'::uuid, '00000000-0000-4000-8000-000000302030'::uuid, 'By growing produce right above the buildings that consume it', 3),
      ('00000000-0000-4000-8000-000000303304'::uuid, '00000000-0000-4000-8000-000000302030'::uuid, 'By freezing leafy greens for several months', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302030'::uuid, '00000000-0000-4000-8000-000000303303'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302030'::uuid, '00000000-0000-4000-8000-000000001723'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301030'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-EN-G1-03 (en, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301031'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301031'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302031'::uuid,
      '00000000-0000-4000-8000-000000301031'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300102'::uuid,
      'The word "insulating" in paragraph 2 is CLOSEST in meaning to:',
      'medium',
      '"insulating" trong ngữ cảnh hấp thụ bức xạ mặt trời và giảm nhiệt độ mái nhà có nghĩa là cách nhiệt, tương đương "heat-shielding".',
      'Notice the effect described next: "absorbs solar heat" and "Lower roof temperatures".',
      55
    from core.subjects as s
    where s.code = 'en';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303311'::uuid, '00000000-0000-4000-8000-000000302031'::uuid, 'heat-shielding', 1),
      ('00000000-0000-4000-8000-000000303312'::uuid, '00000000-0000-4000-8000-000000302031'::uuid, 'fast-growing', 2),
      ('00000000-0000-4000-8000-000000303313'::uuid, '00000000-0000-4000-8000-000000302031'::uuid, 'weight-adding', 3),
      ('00000000-0000-4000-8000-000000303314'::uuid, '00000000-0000-4000-8000-000000302031'::uuid, 'noise-making', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302031'::uuid, '00000000-0000-4000-8000-000000303311'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302031'::uuid, '00000000-0000-4000-8000-000000001723'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301031'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-EN-G1-04 (en, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301032'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301032'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302032'::uuid,
      '00000000-0000-4000-8000-000000301032'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300102'::uuid,
      'Why do engineers mention soil soaked with rainwater in the final sentence?',
      'hard',
      'Khi đất ngấm đầy nước mưa, tải trọng tác động lên mái đạt mức cao hơn nhiều so với đất khô, vì vậy chủ tòa nhà cần kiểm tra khả năng chịu lực tối đa của kết cấu mái.',
      'Wet soil is much heavier than dry soil; focus on "carry the additional weight".',
      65
    from core.subjects as s
    where s.code = 'en';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303321'::uuid, '00000000-0000-4000-8000-000000302032'::uuid, 'To argue that irrigation pipes are never necessary in cities', 1),
      ('00000000-0000-4000-8000-000000303322'::uuid, '00000000-0000-4000-8000-000000302032'::uuid, 'To prove that rooftop gardens fail during dry summers', 2),
      ('00000000-0000-4000-8000-000000303323'::uuid, '00000000-0000-4000-8000-000000302032'::uuid, 'To show that rainwater should replace all fertilizer', 3),
      ('00000000-0000-4000-8000-000000303324'::uuid, '00000000-0000-4000-8000-000000302032'::uuid, 'To highlight the maximum weight the roof structure must safely support', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302032'::uuid, '00000000-0000-4000-8000-000000303324'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302032'::uuid, '00000000-0000-4000-8000-000000001723'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301032'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-SCI-G1-01 (sci, easy)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301033'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301033'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302033'::uuid,
      '00000000-0000-4000-8000-000000301033'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300103'::uuid,
      'Tổng lượng điện phát lên lưới của trạm thí điểm trong cả 4 tháng là bao nhiêu MWh?',
      'easy',
      E'Ta có $102 + 130 + 156 + 175 = 563\\,\\text{MWh}$ (kiểm chứng: tổng sản lượng $650$ trừ tổng tự dùng $87$ bằng $563$).',
      'Cộng cột "Phát lên lưới (MWh)" từ Tháng 1 đến Tháng 4.',
      50
    from core.subjects as s
    where s.code = 'sci';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303331'::uuid, '00000000-0000-4000-8000-000000302033'::uuid, '$540$', 1),
      ('00000000-0000-4000-8000-000000303332'::uuid, '00000000-0000-4000-8000-000000302033'::uuid, '$553$', 2),
      ('00000000-0000-4000-8000-000000303333'::uuid, '00000000-0000-4000-8000-000000302033'::uuid, '$563$', 3),
      ('00000000-0000-4000-8000-000000303334'::uuid, '00000000-0000-4000-8000-000000302033'::uuid, '$650$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302033'::uuid, '00000000-0000-4000-8000-000000303333'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302033'::uuid, '00000000-0000-4000-8000-000000001732'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301033'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-SCI-G1-02 (sci, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301034'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301034'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302034'::uuid,
      '00000000-0000-4000-8000-000000301034'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300103'::uuid,
      'Trong Tháng 1, lượng điện tự dùng tại trạm chiếm bao nhiêu phần trăm so với sản lượng phát của tháng đó?',
      'medium',
      E'Tỷ lệ tự dùng Tháng 1 là $\\dfrac{18}{120} \\times 100\\% = 15\\%$.',
      'Lấy lượng tự dùng Tháng 1 chia cho sản lượng phát Tháng 1.',
      55
    from core.subjects as s
    where s.code = 'sci';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303341'::uuid, '00000000-0000-4000-8000-000000302034'::uuid, E'$12{,}5\\%$', 1),
      ('00000000-0000-4000-8000-000000303342'::uuid, '00000000-0000-4000-8000-000000302034'::uuid, E'$15\\%$', 2),
      ('00000000-0000-4000-8000-000000303343'::uuid, '00000000-0000-4000-8000-000000302034'::uuid, E'$17{,}6\\%$', 3),
      ('00000000-0000-4000-8000-000000303344'::uuid, '00000000-0000-4000-8000-000000302034'::uuid, E'$18\\%$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302034'::uuid, '00000000-0000-4000-8000-000000303342'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302034'::uuid, '00000000-0000-4000-8000-000000001732'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301034'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-SCI-G1-03 (sci, medium)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301035'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301035'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302035'::uuid,
      '00000000-0000-4000-8000-000000301035'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300103'::uuid,
      'Từ Tháng 2 lên Tháng 3, lượng điện phát lên lưới tăng thêm bao nhiêu phần trăm?',
      'medium',
      E'Mức tăng là $156 - 130 = 26\\,\\text{MWh}$. Tỷ lệ tăng là $\\dfrac{26}{130} \\times 100\\% = 20\\%$.',
      'Chia mức chênh lệch (Tháng 3 trừ Tháng 2) cho giá trị Tháng 2.',
      65
    from core.subjects as s
    where s.code = 'sci';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303351'::uuid, '00000000-0000-4000-8000-000000302035'::uuid, E'$20\\%$', 1),
      ('00000000-0000-4000-8000-000000303352'::uuid, '00000000-0000-4000-8000-000000302035'::uuid, E'$16{,}7\\%$', 2),
      ('00000000-0000-4000-8000-000000303353'::uuid, '00000000-0000-4000-8000-000000302035'::uuid, E'$24\\%$', 3),
      ('00000000-0000-4000-8000-000000303354'::uuid, '00000000-0000-4000-8000-000000302035'::uuid, E'$26\\%$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302035'::uuid, '00000000-0000-4000-8000-000000303351'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302035'::uuid, '00000000-0000-4000-8000-000000001732'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301035'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;

  -- VACT-SCI-G1-04 (sci, hard)
  if not exists (select 1 from core.questions where id = '00000000-0000-4000-8000-000000301036'::uuid) then
    insert into core.questions (id, created_by, status)
    values ('00000000-0000-4000-8000-000000301036'::uuid, '00000000-0000-4000-8000-000000000004'::uuid, 'draft');

    insert into core.question_versions (
      id, question_id, version_no, version_status, subject_id, group_version_id,
      content, difficulty, explanation, hint, estimated_seconds
    )
    select
      '00000000-0000-4000-8000-000000302036'::uuid,
      '00000000-0000-4000-8000-000000301036'::uuid,
      1,
      'draft',
      s.id,
      '00000000-0000-4000-8000-000000300103'::uuid,
      E'Giả sử trong Tháng 5, sản lượng phát tăng $10\\%$ so với Tháng 4 và tỷ lệ tự dùng vẫn giữ nguyên bằng tỷ lệ tự dùng của Tháng 4. Khi đó, lượng điện phát lên lưới trong Tháng 5 bằng bao nhiêu MWh?',
      'hard',
      E'Sản lượng phát Tháng 5 là $200 \\cdot 1{,}1 = 220\\,\\text{MWh}$. Tỷ lệ tự dùng Tháng 4 là $\\dfrac{25}{200} = 12{,}5\\%$, nên tự dùng Tháng 5 là $220 \\cdot 12{,}5\\% = 27{,}5\\,\\text{MWh}$. Lượng điện phát lên lưới là $220 - 27{,}5 = 192{,}5\\,\\text{MWh}$.',
      'Tính sản lượng phát Tháng 5 rồi nhân với tỷ lệ phát lên lưới của Tháng 4 ($175/200$).',
      85
    from core.subjects as s
    where s.code = 'sci';

    insert into core.question_options (id, question_version_id, content, sort_order)
    values
      ('00000000-0000-4000-8000-000000303361'::uuid, '00000000-0000-4000-8000-000000302036'::uuid, '$185$', 1),
      ('00000000-0000-4000-8000-000000303362'::uuid, '00000000-0000-4000-8000-000000302036'::uuid, '$187{,}5$', 2),
      ('00000000-0000-4000-8000-000000303363'::uuid, '00000000-0000-4000-8000-000000302036'::uuid, '$190$', 3),
      ('00000000-0000-4000-8000-000000303364'::uuid, '00000000-0000-4000-8000-000000302036'::uuid, '$192{,}5$', 4);

    insert into private.question_answer_keys (question_version_id, correct_option_id, scoring_rule_version)
    values ('00000000-0000-4000-8000-000000302036'::uuid, '00000000-0000-4000-8000-000000303364'::uuid, 'v1');

    insert into core.question_topics (question_version_id, topic_id, weight, is_primary)
    values ('00000000-0000-4000-8000-000000302036'::uuid, '00000000-0000-4000-8000-000000001732'::uuid, 1.0000, true);

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_question('00000000-0000-4000-8000-000000301036'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;
end;
$$;

-- T031.4: Seed one published 4-section V-ACT sample exam (36 published T030
-- question versions, 10 points each = 360.00 total points, 45 minutes).
-- Owned by the dedicated seed author (...0004) so Teacher One (...0003) stays
-- clean for RPC tests. Guarded against immutability triggers on replay.
do $$
begin
  insert into core.exams (id, title, description, exam_type, created_by, status)
  values (
    '00000000-0000-4000-8000-000000310001'::uuid,
    'Đề thi thử V-ACT mẫu (36 câu — 4 phần)',
    'Đề thi mẫu gồm 4 phần (Tiếng Việt, Tiếng Anh, Toán, Tư duy khoa học) dựng từ 36 câu hỏi synthetic T030 đã xuất bản.',
    'full_mock',
    '00000000-0000-4000-8000-000000000004'::uuid,
    'draft'
  )
  on conflict (id) do nothing;

  if not exists (
    select 1
    from core.exam_versions
    where id = '00000000-0000-4000-8000-000000310101'::uuid
      and version_status in ('published', 'archived')
  ) then
    insert into core.exam_versions (
      id, exam_id, version_no, version_status, duration_minutes, scoring_method, published_at
    )
    values (
      '00000000-0000-4000-8000-000000310101'::uuid,
      '00000000-0000-4000-8000-000000310001'::uuid,
      1,
      'draft',
      45,
      'vact_standard',
      null
    )
    on conflict (id) do nothing;

    insert into core.exam_sections (id, exam_version_id, subject_id, title, sort_order)
    select v.id, '00000000-0000-4000-8000-000000310101'::uuid, s.id, v.title, v.sort_order
    from (
      values
        ('00000000-0000-4000-8000-000000310201'::uuid, 'vi', 'Phần 1: Tiếng Việt', 1),
        ('00000000-0000-4000-8000-000000310202'::uuid, 'en', 'Phần 2: Tiếng Anh', 2),
        ('00000000-0000-4000-8000-000000310203'::uuid, 'math', 'Phần 3: Toán', 3),
        ('00000000-0000-4000-8000-000000310204'::uuid, 'sci', 'Phần 4: Tư duy khoa học', 4)
    ) as v(id, subject_code, title, sort_order)
    join core.subjects as s on s.code = v.subject_code
    on conflict (id) do nothing;

    insert into core.exam_questions (id, exam_section_id, question_version_id, points, sort_order)
    values
      -- Phần 1: Tiếng Việt (6 câu lẻ + 4 câu cụm GRP-VI-01)
      ('00000000-0000-4000-8000-000000311001'::uuid, '00000000-0000-4000-8000-000000310201'::uuid, '00000000-0000-4000-8000-000000302001'::uuid, 10.00, 1),
      ('00000000-0000-4000-8000-000000311002'::uuid, '00000000-0000-4000-8000-000000310201'::uuid, '00000000-0000-4000-8000-000000302002'::uuid, 10.00, 2),
      ('00000000-0000-4000-8000-000000311003'::uuid, '00000000-0000-4000-8000-000000310201'::uuid, '00000000-0000-4000-8000-000000302003'::uuid, 10.00, 3),
      ('00000000-0000-4000-8000-000000311004'::uuid, '00000000-0000-4000-8000-000000310201'::uuid, '00000000-0000-4000-8000-000000302004'::uuid, 10.00, 4),
      ('00000000-0000-4000-8000-000000311005'::uuid, '00000000-0000-4000-8000-000000310201'::uuid, '00000000-0000-4000-8000-000000302005'::uuid, 10.00, 5),
      ('00000000-0000-4000-8000-000000311006'::uuid, '00000000-0000-4000-8000-000000310201'::uuid, '00000000-0000-4000-8000-000000302006'::uuid, 10.00, 6),
      ('00000000-0000-4000-8000-000000311007'::uuid, '00000000-0000-4000-8000-000000310201'::uuid, '00000000-0000-4000-8000-000000302025'::uuid, 10.00, 7),
      ('00000000-0000-4000-8000-000000311008'::uuid, '00000000-0000-4000-8000-000000310201'::uuid, '00000000-0000-4000-8000-000000302026'::uuid, 10.00, 8),
      ('00000000-0000-4000-8000-000000311009'::uuid, '00000000-0000-4000-8000-000000310201'::uuid, '00000000-0000-4000-8000-000000302027'::uuid, 10.00, 9),
      ('00000000-0000-4000-8000-000000311010'::uuid, '00000000-0000-4000-8000-000000310201'::uuid, '00000000-0000-4000-8000-000000302028'::uuid, 10.00, 10),
      -- Phần 2: Tiếng Anh (6 câu lẻ + 4 câu cụm GRP-EN-01)
      ('00000000-0000-4000-8000-000000311011'::uuid, '00000000-0000-4000-8000-000000310202'::uuid, '00000000-0000-4000-8000-000000302007'::uuid, 10.00, 1),
      ('00000000-0000-4000-8000-000000311012'::uuid, '00000000-0000-4000-8000-000000310202'::uuid, '00000000-0000-4000-8000-000000302008'::uuid, 10.00, 2),
      ('00000000-0000-4000-8000-000000311013'::uuid, '00000000-0000-4000-8000-000000310202'::uuid, '00000000-0000-4000-8000-000000302009'::uuid, 10.00, 3),
      ('00000000-0000-4000-8000-000000311014'::uuid, '00000000-0000-4000-8000-000000310202'::uuid, '00000000-0000-4000-8000-000000302010'::uuid, 10.00, 4),
      ('00000000-0000-4000-8000-000000311015'::uuid, '00000000-0000-4000-8000-000000310202'::uuid, '00000000-0000-4000-8000-000000302011'::uuid, 10.00, 5),
      ('00000000-0000-4000-8000-000000311016'::uuid, '00000000-0000-4000-8000-000000310202'::uuid, '00000000-0000-4000-8000-000000302012'::uuid, 10.00, 6),
      ('00000000-0000-4000-8000-000000311017'::uuid, '00000000-0000-4000-8000-000000310202'::uuid, '00000000-0000-4000-8000-000000302029'::uuid, 10.00, 7),
      ('00000000-0000-4000-8000-000000311018'::uuid, '00000000-0000-4000-8000-000000310202'::uuid, '00000000-0000-4000-8000-000000302030'::uuid, 10.00, 8),
      ('00000000-0000-4000-8000-000000311019'::uuid, '00000000-0000-4000-8000-000000310202'::uuid, '00000000-0000-4000-8000-000000302031'::uuid, 10.00, 9),
      ('00000000-0000-4000-8000-000000311020'::uuid, '00000000-0000-4000-8000-000000310202'::uuid, '00000000-0000-4000-8000-000000302032'::uuid, 10.00, 10),
      -- Phần 3: Toán (6 câu lẻ)
      ('00000000-0000-4000-8000-000000311021'::uuid, '00000000-0000-4000-8000-000000310203'::uuid, '00000000-0000-4000-8000-000000302013'::uuid, 10.00, 1),
      ('00000000-0000-4000-8000-000000311022'::uuid, '00000000-0000-4000-8000-000000310203'::uuid, '00000000-0000-4000-8000-000000302014'::uuid, 10.00, 2),
      ('00000000-0000-4000-8000-000000311023'::uuid, '00000000-0000-4000-8000-000000310203'::uuid, '00000000-0000-4000-8000-000000302015'::uuid, 10.00, 3),
      ('00000000-0000-4000-8000-000000311024'::uuid, '00000000-0000-4000-8000-000000310203'::uuid, '00000000-0000-4000-8000-000000302016'::uuid, 10.00, 4),
      ('00000000-0000-4000-8000-000000311025'::uuid, '00000000-0000-4000-8000-000000310203'::uuid, '00000000-0000-4000-8000-000000302017'::uuid, 10.00, 5),
      ('00000000-0000-4000-8000-000000311026'::uuid, '00000000-0000-4000-8000-000000310203'::uuid, '00000000-0000-4000-8000-000000302018'::uuid, 10.00, 6),
      -- Phần 4: Tư duy khoa học (6 câu lẻ + 4 câu cụm GRP-SCI-01)
      ('00000000-0000-4000-8000-000000311027'::uuid, '00000000-0000-4000-8000-000000310204'::uuid, '00000000-0000-4000-8000-000000302019'::uuid, 10.00, 1),
      ('00000000-0000-4000-8000-000000311028'::uuid, '00000000-0000-4000-8000-000000310204'::uuid, '00000000-0000-4000-8000-000000302020'::uuid, 10.00, 2),
      ('00000000-0000-4000-8000-000000311029'::uuid, '00000000-0000-4000-8000-000000310204'::uuid, '00000000-0000-4000-8000-000000302021'::uuid, 10.00, 3),
      ('00000000-0000-4000-8000-000000311030'::uuid, '00000000-0000-4000-8000-000000310204'::uuid, '00000000-0000-4000-8000-000000302022'::uuid, 10.00, 4),
      ('00000000-0000-4000-8000-000000311031'::uuid, '00000000-0000-4000-8000-000000310204'::uuid, '00000000-0000-4000-8000-000000302023'::uuid, 10.00, 5),
      ('00000000-0000-4000-8000-000000311032'::uuid, '00000000-0000-4000-8000-000000310204'::uuid, '00000000-0000-4000-8000-000000302024'::uuid, 10.00, 6),
      ('00000000-0000-4000-8000-000000311033'::uuid, '00000000-0000-4000-8000-000000310204'::uuid, '00000000-0000-4000-8000-000000302033'::uuid, 10.00, 7),
      ('00000000-0000-4000-8000-000000311034'::uuid, '00000000-0000-4000-8000-000000310204'::uuid, '00000000-0000-4000-8000-000000302034'::uuid, 10.00, 8),
      ('00000000-0000-4000-8000-000000311035'::uuid, '00000000-0000-4000-8000-000000310204'::uuid, '00000000-0000-4000-8000-000000302035'::uuid, 10.00, 9),
      ('00000000-0000-4000-8000-000000311036'::uuid, '00000000-0000-4000-8000-000000310204'::uuid, '00000000-0000-4000-8000-000000302036'::uuid, 10.00, 10)
    on conflict (id) do nothing;

    perform set_config(
      'request.jwt.claims',
      '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000004"}',
      true
    );
    set local role authenticated;
    perform api.publish_exam('00000000-0000-4000-8000-000000310001'::uuid);
    reset role;
    perform set_config('request.jwt.claims', '', true);
  end if;
end;
$$;
