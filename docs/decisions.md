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
