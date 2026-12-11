# Quyết định kỹ thuật

## T014.5 — Phân quyền Identity

**Trạng thái: đề xuất, chờ mentor duyệt.**

- Luồng chính đi qua Hono. `requireBearer` xác minh JWT và lấy danh tính. `requireRole` kiểm vai trò hiện hành trong PostgreSQL qua `api.has_current_role`, dùng token của chính người gọi. Quyền trên từng tài nguyên vẫn được kiểm ở route/use case và trong DB theo nghiệp vụ.
- Khi client gọi trực tiếp Supabase Data API, PostgreSQL là lớp cưỡng chế độc lập. Chỉ schema `api` được công bố theo allowlist, với `GRANT`, policy và kiểm tra người gọi tại view/RPC có liên quan. Không mở `core` hoặc `private` để xử lý khi Hono gặp lỗi.
- Khi không xác minh được quyền do lỗi cấu hình hoặc DB, Hono trả `503` và dừng yêu cầu. `403` dùng khi DB đã xác nhận người gọi thiếu vai trò.

Căn cứ Word v2.2 §53, §58 và [ma trận T014](T014-Ma-tran-phan-quyen.md). Mentor cần xác nhận ma trận và hai đường kiểm quyền trước khi merge.
