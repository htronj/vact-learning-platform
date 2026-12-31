# Quyết định kỹ thuật

## T014.5 — Phân quyền Identity

**Trạng thái: đề xuất, chờ mentor duyệt.**

- Luồng chính đi qua Hono. `requireBearer` xác minh JWT và lấy danh tính. `requireRole` kiểm vai trò hiện hành trong PostgreSQL qua `api.has_current_role`, dùng token của chính người gọi. Quyền trên từng tài nguyên vẫn được kiểm ở route/use case và trong DB theo nghiệp vụ.
- Khi client gọi trực tiếp Supabase Data API, PostgreSQL là lớp cưỡng chế độc lập. Chỉ schema `api` được công bố theo allowlist, với `GRANT`, policy và kiểm tra người gọi tại view/RPC có liên quan. Không mở `core` hoặc `private` để xử lý khi Hono gặp lỗi.
- Khi không xác minh được quyền do lỗi cấu hình hoặc DB, Hono trả `503` và dừng yêu cầu. `403` dùng khi DB đã xác nhận người gọi thiếu vai trò.

Căn cứ Word v2.2 §53, §58 và [ma trận T014](T014-Ma-tran-phan-quyen.md). Mentor cần xác nhận ma trận và hai đường kiểm quyền trước khi merge.

## T019 — Bài giảng: soạn, đọc, công bố

**Trạng thái: chủ dự án cho tự duyệt (18/12/2026).**

- Teacher quản lý bài mình tạo (2a); Admin quản lý mọi bài và có lối vào riêng `/admin/cms`, kể cả khi không có vai trò Teacher.
- Học sinh và mọi vai trò khác chỉ đọc bài đã công bố dưới chuyên đề đang hiển thị (`api.lessons`). Nháp, bài dưới nhánh ẩn và id không tồn tại cùng trả 404.
- Công bố hay gỡ công bố đổi cột `status` theo đúng quyền sửa (RLS). Bài đã công bố phải có nội dung (CHECK `lessons_published_has_content`).
- Bài giảng sửa trực tiếp, không có phiên bản (versioning chỉ áp dụng cho câu hỏi, đề và dữ kiện chung theo Word §30). Sửa bài đã công bố thì học sinh thấy ngay; giao diện có cảnh báo.
- Tác giả được gỡ công bố bài của mình. Bài đã về nháp thì xoá được như mọi bản nháp: học sinh không còn thấy bài, và chưa có dữ liệu nào tham chiếu bài giảng. Nếu sau này lượt học hoặc tiến độ gắn với bài, cần chuyển sang lưu trữ thay vì xoá.
- Nội dung Markdown hiển thị bằng react-markdown (bỏ HTML thô, lọc URL) và KaTeX (`trust: false`). Ảnh chỉ hiện khi cùng origin; ảnh từ host ngoài hiện dạng liên kết để tránh lộ IP học sinh. Kho ảnh riêng thuộc T020.

## T020 — Tài nguyên học tập

**Trạng thái: chủ dự án cho tự duyệt (18/12/2026).** Các giá trị dưới đây được chọn để lấp những điểm Word §30 và T004.4 còn bỏ ngỏ.

- Mỗi tài nguyên hoặc là tệp lưu trong bucket private (`storage_path` là object key do server sinh, kèm `file_type` và `file_size`), hoặc là liên kết ngoài `https` (`external_url`, ví dụ PDF lớn trên Google Drive hoặc video có quyền dùng). Bắt buộc có đúng một trong hai.
- `resource_type` nhận một trong các giá trị: `document`, `image`, `video`, `link`. Loại `link` luôn là liên kết ngoài. Ảnh luôn là tệp lưu trữ, không dùng ảnh ngoài để tránh lộ IP học sinh (giống T019). Tài liệu và video có thể là tệp hoặc liên kết; video ưu tiên nhúng liên kết có quyền dùng theo §55.
- Tệp tối đa 50 MB (giới hạn mỗi tệp của Supabase Free); PDF lớn hơn dùng liên kết Drive.
- Object key không đổi suốt vòng đời của tài nguyên. Bucket suy ra từ trạng thái: `pending` và `rejected` nằm ở `temporary-uploads`, đã kiểm (`ready`, `published`, `archived`) nằm ở `documents`. Bước kiểm (T020.4) chuyển object sang bucket mới và giữ nguyên key.
- DB chưa ràng buộc chiều chuyển trạng thái; RPC kiểm duyệt ở T020.4 sẽ chặn việc bỏ qua bước kiểm (ví dụ `pending` → `published`).
- `status` theo luồng §55: `pending` (đã tải lên, chưa kiểm tra), `ready` (đã kiểm tra), `published` (học sinh được xem), `rejected` (không qua kiểm tra), `archived` (đã thu hồi).
- `visibility` gồm `private` (chỉ người quản lý thấy) và `learners` (mọi học sinh đã đăng nhập thấy khi tài nguyên đã công bố). Phạm vi theo lớp sẽ thêm sau.
- `uploaded_by` có khoá ngoại tới `profiles` và không xoá dây chuyền. Người tải lên và vị trí tệp không đổi được sau khi tạo.
- Khi bài giảng hoặc chuyên đề bị xoá thì liên kết tài nguyên của nó cũng bị xoá theo. Nếu sau này xoá chuyên đề đã công bố cần giữ lịch sử, đổi sang lưu trữ chuyên đề. Tài nguyên còn đang được liên kết thì không xoá được, chỉ có thể lưu trữ (archive).
- Mặc định từ chối mọi truy cập. Quyền truy cập sẽ được mở ở T020.2–T020.7.
- Bucket `documents` (T020.2) là private, giới hạn 50 MB và chỉ nhận PDF, PNG, JPEG, WebP. Không nhận SVG hay HTML vì có thể gây XSS. Cấu hình bucket chỉ được đổi qua migration, không sửa trên dashboard.
- **Hướng cấp URL ký (cho T020.3 và T020.7).** Hono tạo URL ký bằng client mang token của chính người dùng, đúng hướng dẫn trong AGENTS.md. Muốn vậy, mỗi bucket cần policy hẹp trên `storage.objects`: giới hạn đúng `bucket_id`, và gọi hàm `private.can_read_resource` (SECURITY DEFINER, `search_path` cố định) để đối chiếu `core.resources` theo trạng thái, visibility và vai trò. Riêng upload (T020.3) không cần hàm này: policy đọc `core.resources` bằng quyền SELECT của chính người gọi. Bucket `temporary-uploads` được tạo ở T020.3, cùng các giới hạn trên và kế hoạch dọn upload bỏ dở.
- **Upload (T020.3).**
  - `api.start_resource_upload` chạy với quyền người gọi, chỉ dành cho Teacher và Admin. Hàm ghi một tài nguyên `pending` và tự sinh object key `<id>.<ext>`; người gọi không chọn được đường dẫn.
  - Hono lấy URL ký cho đúng key đó, bằng token của người dùng.
  - Trên `storage.objects` chỉ có một policy INSERT: người tải lên được tạo đúng object của tài nguyên `pending` của mình, trong bucket `temporary-uploads`. Không có policy đọc, sửa hay xoá.
  - URL ký upload của Storage có hạn cố định 2 giờ và chỉ dùng được một lần, vì object đã tồn tại thì lần sau bị từ chối.
  - Policy INSERT `temporary_uploads_insert_pending` áp khi ký URL và mỗi khi người tải lên tạo object bằng JWT. Khi tài nguyên còn `pending`, chủ sở hữu có thể upload trực tiếp bằng JWT mà không chịu hạn 2 giờ của URL ký. Chấp nhận vì chỉ tạo được object đúng key của tài nguyên `pending` thuộc sở hữu của mình và không thể ghi đè. Bước kiểm tệp (T020.4) không tin object chỉ vì nó tồn tại.
  - Khi xác nhận tài nguyên `pending` chưa có tệp, T020.4 trả `409 RESOURCE_FILE_MISSING`. Việc dọn upload bỏ dở theo §55 được theo dõi riêng.
  - Mỗi người có tối đa 20 upload chưa xong (`pending`); vượt quá thì API trả 429 `RESOURCE_UPLOAD_LIMIT`. Giới hạn đặt trong RPC nên áp cho cả đường gọi qua Data API.
  - **Ràng buộc cho T020.4:**
    - Storage chỉ kiểm policy lúc ký URL. Khi upload bằng token, Storage chạy quyền superuser, nên trong 2 giờ token chưa dùng vẫn tạo lại được object ở đúng key đó.
    - Vì vậy không tin một object trong `temporary-uploads` chỉ vì nó tồn tại, và không tin `file_type`/`file_size` do client khai. Bước kiểm phải đọc kích thước, kiểu và magic bytes thật của object rồi ghi đè vào `core.resources`.
    - Bước dọn dẹp xoá cả object của các tài nguyên không còn `pending`.
- **Kiểm tệp (T020.4, phương án A).** Hono dùng token người gọi để tra tài nguyên `pending` của chính họ. Sau khi xác nhận chủ sở hữu, Hono dùng client riêng với `SUPABASE_SECRET_KEY` để đọc tệp từ `temporary-uploads` và kiểm MIME, magic bytes, kích thước thực tế. Tệp hợp lệ được ghi nguyên byte vào `documents` cùng key, xoá bản tạm và ghi metadata đã kiểm ở trạng thái `ready`. Tệp sai bị xoá và tài nguyên chuyển sang `rejected`. Nếu cấp các quyền này cho token người tải lên, họ có thể ghi thẳng vào `documents` và gọi RPC xác nhận qua Data API để bỏ qua bước kiểm tệp. Storage giữ policy insert của T020.3 và RPC kết thúc chỉ cấp quyền thực thi cho `service_role`. Chủ môi trường cần đặt Wrangler secret `SUPABASE_SECRET_KEY` riêng cho preview và production.
  - Thứ tự: chép sang `documents` → ghi kết quả → xoá bản tạm. Nếu ghi kết quả lỗi, Hono xoá bản vừa chép và giữ bản tạm để người tải lên thử lại. Nếu xoá bản tạm lỗi, job dọn dẹp xử lý vì tài nguyên đã hết `pending`.
  - Tệp được giữ trong bộ nhớ Worker (tối đa 50 MB) trong lúc kiểm. Cần đo với tệp 50 MB khi deploy preview; nếu sát giới hạn 128 MB thì hạ trần hoặc chuyển sang copy phía server.
  - Chỉ kiểm phần đầu tệp nên tệp lai PDF/HTML vẫn qua được. T020.7 phải cấp URL tải với `Content-Disposition: attachment` và không hiển thị inline trên cùng origin.
- **Tải tài nguyên (T020.7, cập nhật hướng cấp URL tải).** Hono tra quyền bằng RLS với token người gọi, sau đó dùng `SUPABASE_SECRET_KEY` để ký URL tệp có hạn 300 giây. URL tải về yêu cầu `Content-Disposition: attachment`. Có thể xem PDF trực tiếp trên origin riêng của Supabase vì tệp đã qua kiểm tra magic bytes PDF và được lưu với kiểu `application/pdf`.
  - Bất biến: bucket `documents` không bao giờ có policy SELECT cho người dùng. RPC truy cập trả `storage_path` cho người được xem, nên chỉ biết key không được đồng nghĩa với có quyền tải.
- **Xem và tải tài liệu (T020.6/T020.7, chủ dự án chốt 19/12/2026).** PDF có cả xem trước inline (`purpose=preview`, URL ký không kèm `download`, hiển thị trên origin Supabase) và tải về (`attachment`). Các loại tệp khác chỉ tải về. Quy tắc "luôn attachment" của T020.7 được thay bằng quy tắc này. T020.8 kiểm cả hai đường với người ngoài phạm vi và người có quyền.

## T022 — Tiến độ bài học

- **Bảng `core.lesson_progress` (T022.1).** Hai điểm T004.4 còn để chờ được chốt tạm như sau, có thể đổi trước khi T022.2 dùng:
  - Khoá chính ghép (`user_id`, `lesson_id`) là khoá upsert. Mỗi người học có đúng một dòng cho mỗi bài.
  - `status` gồm `in_progress` và `completed`. `completed` luôn đi cùng 100 % và có `completed_at`; `in_progress` không có `completed_at`.
  - `progress_percent` là `numeric(5,2)` trong khoảng 0–100. Xoá hồ sơ hoặc bài học thì xoá luôn tiến độ.
  - Người học chỉ đọc được dòng của mình. Client chưa được ghi trực tiếp: T022.2 thêm RPC lấy người học từ token và chỉ cho ghi bài học mà người đó đọc được.
- **Ghi tiến độ (T022.2).** `PUT /api/v1/lessons/{id}/progress` gọi `api.set_lesson_progress` (SECURITY INVOKER) bằng token người học. RPC không có tham số người dùng, body thừa trường như `userId` bị từ chối.
  - RLS chỉ cho ghi dòng có `user_id = auth.uid()` trên bài học hiện trong `api.lessons`. Bài nháp, bài thuộc chuyên đề ẩn và bài không tồn tại đều trả 404.
  - Quyền cột chỉ gồm `status` và `progress_percent`. Trigger đặt `updated_at` và `completed_at` từ server, nên kể cả ghi thẳng vào bảng cũng không đặt lùi được thời điểm hoàn thành.
  - Phần trăm có quá 2 chữ số thập phân bị từ chối, không làm tròn. Ghi sau thắng: người học có thể quay lại `in_progress`, khi đó `completed_at` bị xoá.

## T049.5 — Điều chỉnh mục lộ trình

**Trạng thái: chốt tạm, chờ T060.2 mở quyền theo lớp.**

- Endpoint `PATCH /api/v1/study-plan/items/{id}` gọi RPC `api.update_study_plan_item` (`SECURITY DEFINER`, role `study_plan_item_editor` tối thiểu quyền, `search_path = ''`).
- Do repo chưa có bảng lớp học/thành viên lớp (`classes`/`class_members`) trước `T060.2`, quyền ghi được áp dụng theo nguyên tắc fail-closed và không lộ sự tồn tại bản ghi:
  - `Admin` được phép điều chỉnh mục lộ trình đã xác minh.
  - `Teacher` (chưa kèm `Admin`) bị từ chối `403`/`42501` (`teacher class scope verification pending T060.2`) trước khi đọc bản ghi.
  - `Student` và người gọi thiếu vai trò luôn bị từ chối `403`/`42501`.
- Khi `T060.2` hoàn thiện bảng lớp học và quan hệ giáo viên–học sinh, cần bổ sung kiểm tra tư cách lớp vào nhánh `Teacher` của `api.update_study_plan_item`, policy RLS tương ứng, **và** lọc nhánh `visible` đệ quy cho `topic` (chặn/mask topic nháp hoặc nhánh ẩn) đối với `Teacher`.
- `Admin` được phép chỉnh sửa mục lộ trình kể cả trên kế hoạch `archived`/`completed` nếu cần hiệu chỉnh dữ liệu hỗ trợ; phạm vi ngày vẫn bị khóa trong `[start_date, end_date]` (`start_date`/`end_date` bất biến theo quyền cột, giữ least-privilege `SELECT`-only trên `core.study_plans`).

## T050 — Quy đổi thời lượng, múi giờ và hạn thi

- **Bảng quy đổi `daily_study_minutes` (T050.1):**

| `daily_study_minutes`         | Số câu mỗi nhiệm vụ luyện tập | Số nhiệm vụ tối đa/ngày |
| ----------------------------- | ----------------------------: | ----------------------: |
| Mặc định (`null` hoặc `<= 0`) |                            10 |                       1 |
| `1–20` phút                   |                             5 |                       1 |
| `21–35` phút                  |                             8 |                       1 |
| `36–50` phút                  |                            10 |                       1 |
| `51–75` phút                  |                            15 |                       2 |
| `> 75` phút                   |                            20 |                       2 |

- **Múi giờ (T050.2):** `core.student_settings.time_zone` được trả ra trong `api.get_my_study_plan()` và `api.get_study_plan_inputs()` (mặc định `'Asia/Ho_Chi_Minh'` khi trống hoặc không hợp lệ). Khi sinh lộ trình mà không truyền `startDate`, ngày bắt đầu ("hôm nay") được tính theo múi giờ địa phương của học sinh để đổi nhiệm vụ đúng sau nửa đêm địa phương.
- **Hạn thi (T050.3):** Khi `exam_date` cách `startDate` trong khoảng `diffDays = 1..5` (tức còn `2..6` ngày tính cả ngày bắt đầu), lộ trình nén số ngày xuống `planDays = diffDays + 1` và giữ nguyên thứ tự ưu tiên chuyên đề; khi `exam_date` là hôm nay (`diffDays = 0`), sinh 1 nhiệm vụ `retest` nước rút cho chuyên đề ưu tiên cao nhất. Khi chưa đặt, đã qua hoặc `diffDays >= 6`, giữ chu trình đủ 7 ngày. `maxTasksPerDay: 2` là trần năng lực mỗi ngày để các phiên bản lập lịch đa nhiệm tiếp theo sử dụng.
