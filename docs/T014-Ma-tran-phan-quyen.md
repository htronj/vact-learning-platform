# T014 — Ma trận phân quyền Identity

Bản đề xuất để mentor duyệt theo Word v2.2 §53, §58 và các migration Identity. Student, Teacher và Admin trong bảng là các tài khoản thử có từng vai trò riêng. Với tài khoản nhiều vai trò, `requireRole` kiểm vai trò được yêu cầu trong cơ sở dữ liệu.

## Hono API

| Tài nguyên                                              | Thao tác                         | Khách       | Student     | Teacher     | Admin       |
| ------------------------------------------------------- | -------------------------------- | ----------- | ----------- | ----------- | ----------- |
| `/api/health`, `/api/v1/health`, `/api/v1/openapi.json` | GET                              | 200         | 200         | 200         | 200         |
| `/api/v1/docs`                                          | GET                              | 200 khi bật | 200 khi bật | 200 khi bật | 200 khi bật |
| `/api/v1/preview/examples`                              | GET dữ liệu giả lập trên preview | 200         | 200         | 200         | 200         |
| `/api/v1/auth/session`                                  | GET danh tính của mình           | 401         | 200         | 200         | 200         |
| `/api/v1/admin/access`                                  | GET kiểm quyền Admin             | 401         | 403         | 403         | 200         |
| `/api/v1/me` (T015.1)                                   | GET hồ sơ và vai trò của mình    | 401         | 200         | 200         | 200         |
| Các route trên                                          | POST                             | 404         | 404         | 404         | 404         |

Swagger UI trả 404 cho mọi vai trò khi tắt. Route kiểm quyền Admin chỉ trả xác nhận quyền, không có thao tác quản trị dữ liệu. Giao diện hồ sơ và danh sách vai trò thuộc T015.

## Supabase Data API

| Tài nguyên                                                                                         | Thao tác                        | Khách    | Student      | Teacher      | Admin        |
| -------------------------------------------------------------------------------------------------- | ------------------------------- | -------- | ------------ | ------------ | ------------ |
| `api.preview_examples`                                                                             | Đọc dữ liệu giả lập             | Cho phép | Cho phép     | Cho phép     | Cho phép     |
| `api.preview_examples`                                                                             | Ghi                             | Chặn     | Chặn         | Chặn         | Chặn         |
| `api.has_current_role`                                                                             | Kiểm các vai trò của chính mình | Chặn     | Chỉ Student  | Chỉ Teacher  | Chỉ Admin    |
| `api.get_current_profile` (T015.1)                                                                 | Đọc hồ sơ và vai trò của mình   | Chặn     | Chỉ của mình | Chỉ của mình | Chỉ của mình |
| `core.profiles`, `core.roles`, `core.user_roles`, `core.student_settings`, `core.preview_examples` | Đọc và ghi qua REST             | Chặn     | Chặn         | Chặn         | Chặn         |
| `private.has_role`, `private.provision_identity`                                                   | Gọi trực tiếp qua REST          | Chặn     | Chặn         | Chặn         | Chặn         |

`core.profiles` giữ policy SQL đọc và sửa hồ sơ của mình, chỉ cho ghi `full_name` và `avatar_path` khi có vai trò hợp lệ. Quyền SQL đó không mở `core` qua PostgREST. Admin vẫn dùng vai PostgreSQL `authenticated` và các đường công bố theo allowlist.

## Kiểm chứng lại

1. Chạy `pnpm exec vitest run apps/api/src/role-access.test.ts` để kiểm đọc/ghi theo ma trận Hono, lỗi DB và OpenAPI.
2. Trên project Supabase local dùng riêng cho T014, chạy migration và seed sạch, sau đó chạy `supabase test db`. Ca `current_role.test.sql` kiểm grants và phạm vi danh tính của RPC.
3. Dùng project thử tại `http://127.0.0.1:55321`, giữ `schemas = ["api"]`. Tạo ba tài khoản giả lập và gán chính xác một vai trò cho mỗi tài khoản trong `core.user_roles`. Lấy access token qua Supabase Auth, đặt `T014_SUPABASE_URL`, `T014_PUBLISHABLE_KEY`, `T014_STUDENT_TOKEN`, `T014_TEACHER_TOKEN` và `T014_ADMIN_TOKEN` cho tiến trình chạy `node scripts/test-identity-data-api.mjs`. Không lưu token vào fixture hoặc log.

Quyết định đường phân quyền và trạng thái review được ghi trong [docs/decisions.md](decisions.md).

## Kết quả ngày 11/12/2026

| Mục    | Bằng chứng                                                                                                                                                                                                                                              |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T014.1 | Ma trận bám các route và bảng đã có. Chờ mentor duyệt.                                                                                                                                                                                                  |
| T014.2 | `requireRole` dùng RPC theo người gọi. Wrangler local xác nhận `401` cho khách, `403` cho Student và Teacher, `200` cho Admin bằng token ES256 từ Supabase local.                                                                                       |
| T014.3 | 30/30 ca Vitest qua, bao gồm ma trận Hono và kiểm OpenAPI.                                                                                                                                                                                              |
| T014.4 | Khởi tạo Supabase local mới, áp dụng 7 migration và nạp 2 tệp seed. `supabase test db` qua 17/17 ca. Script REST qua 68/68 ca với publishable key và token Supabase theo từng vai trò. `core` và `private` đều bị PostgREST từ chối qua schema profile. |
| T014.5 | Đã ghi quyết định trong `docs/decisions.md`. Chờ mentor duyệt.                                                                                                                                                                                          |

Typecheck, lint, Wrangler build dry run và `git diff --check` đều qua. Kiểu RPC trong `@vact/shared` đã đối chiếu với đầu ra `supabase gen types` từ DB thử.
