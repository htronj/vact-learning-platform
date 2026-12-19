# V-ACT Learning Platform

Nền tảng học và luyện thi Đánh giá năng lực ĐHQG TP.HCM. Workspace gồm React/Vite, Hono trên Cloudflare Workers và package hợp đồng API dùng chung.

## Chạy local

Yêu cầu Node.js 22.13 trở lên trong dòng 22 hoặc Node.js 24 trở lên, cùng phiên bản pnpm ghi trong `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Nếu chưa cài pnpm trên Windows, có thể thay `pnpm` bằng `npx.cmd --yes pnpm@10.34.9` trong các lệnh trên.

- Web Vite tại `http://localhost:5173`.
- API tại `http://127.0.0.1:8787/api/v1/health`.
- OpenAPI tại `http://127.0.0.1:8787/api/v1/openapi.json`.

Vite chuyển tiếp `/api/*` đến Wrangler. Các trang đăng nhập, chuyên đề, phòng thi, giáo viên và quản trị hiện chỉ có khung điều hướng.

Để thử SPA và API trên cùng một origin, chạy `pnpm --filter api dev` và mở `http://127.0.0.1:8787/` hoặc `http://127.0.0.1:8787/exam/1`. Wrangler tự build Vite trước khi phục vụ SPA. `pnpm build` dùng cùng thứ tự và chạy Wrangler ở chế độ dry-run.

## Supabase local

Bật Docker hoặc Podman trước khi khởi động Supabase từ thư mục gốc.

```sh
npx supabase@3.5.0 start
pnpm gen:types
```

Mở Studio tại `http://127.0.0.1:54323`. Chỉ dùng `npx supabase@3.5.0 db reset` khi DB local có thể xóa. Lệnh áp dụng lại migration và seed dữ liệu giả. `pnpm gen:types` đọc schema local và cập nhật `packages/shared/database.types.ts`. Web và API dùng `import type { Database } from '@vact/shared'` khi cần truy cập kiểu DB.

## Luồng dữ liệu minh họa T009

Nếu DB local đã có từ trước, áp dụng migration mới và chạy seed minh họa bằng `npx supabase@3.5.0 db push` và `npx supabase@3.5.0 db query --file supabase/seed.preview.sql`. Hai lệnh dùng DB local theo mặc định.

Tạo `apps/api/.dev.vars` (được Git bỏ qua). Lấy URL và khóa publishable của stack local từ `npx supabase@3.5.0 status`. Khi thử xác nhận tệp, lấy thêm khóa secret local từ cùng lệnh.

```dotenv
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_PUBLISHABLE_KEY=<local-publishable-key>
SUPABASE_SECRET_KEY=<local-secret-key>
API_DOCS_ENABLED=true
```

API dùng `SUPABASE_SECRET_KEY` để xác nhận tệp tài nguyên sau khi kiểm tra quyền sở hữu. Chủ môi trường cần đặt khóa tương ứng dưới dạng Wrangler secret cho Worker preview và production. Khóa chỉ dùng ở API.

Kiểm quyền tải/xem tài liệu trên stack local (T020.8): chạy `supabase start` và `pnpm --filter api dev`, lấy access token của giáo viên mẫu và học sinh mẫu qua Supabase Auth, rồi đặt `T020_PUBLISHABLE_KEY`, `T020_TEACHER_TOKEN`, `T020_STUDENT_TOKEN` cho tiến trình `node scripts/test-resource-access.mjs`. Script tải lên một PDF giả lập chưa công bố. Giáo viên sở hữu là đối chứng: nhận URL, xem và tải được. Học sinh và khách không nhận URL ký, không đọc hay tự ký được object trong Storage. API phải có `SUPABASE_SECRET_KEY` trong `apps/api/.dev.vars` và `SUPABASE_URL` trỏ tới `http://127.0.0.1:54321`; script dừng trước khi tải lên nếu URL upload không thuộc Storage local. Script không in token hay URL ký. Mỗi lần chạy để lại hai tài liệu thử ở trạng thái `ready`; dọn bằng `supabase db reset` khi DB local bỏ được. Script không kiểm URL hết hạn sau 300 giây (đã kiểm tay ở T020.7).

Chạy `pnpm --filter api dev`. Trang chủ đọc dữ liệu qua `/api/v1/preview/examples`. Swagger UI ở `/api/v1/docs` khi bật `API_DOCS_ENABLED`.

Để triển khai lại preview, dùng tài khoản Cloudflare được cấp quyền và cấu hình `env.preview` trong Wrangler. Nếu cần cập nhật khóa, chạy `pnpm --filter api exec wrangler secret put SUPABASE_PUBLISHABLE_KEY --env preview` và nhập khóa publishable của Supabase preview. Sau đó chạy `pnpm --filter api exec wrangler deploy --env preview`. Supabase preview chỉ nạp dữ liệu minh họa từ `supabase/seed.preview.sql`.

### Kiểm chứng preview T009

- [Worker preview](https://vact.vact-learning-platform.workers.dev/) hiển thị cả hai bản ghi Supabase trên trang chủ ở 1280 px và 390 px. Tải trực tiếp `/exam/1` mở đúng phòng thi, asset trả `304` khi gửi lại ETag và API sai tuyến trả `404 application/problem+json`.
- [Swagger UI preview](https://vact.vact-learning-platform.workers.dev/api/v1/docs) gọi `/api/v1/health` và `/api/v1/preview/examples`, cả hai trả `200`. Quyền `anon` chỉ đọc view minh họa và không đọc được bảng gốc hoặc hồ sơ.
- Supabase CLI khởi tạo một DB local tạm và áp dụng đủ hai migration cùng hai tệp seed. DB có hai hồ sơ giả, hai bản ghi minh họa và RLS đang bật trên bảng `core.preview_examples`.
- Ngày 05/12/2026, trên Worker preview ban đầu, `wrangler tail --env preview --format json` ghi nhận CPU lần lượt `15, 9, 2, 2, 2, 2 ms` cho sáu request đọc dữ liệu, mỗi request trả `200`. Cloudflare công bố giới hạn Workers Free là 10 ms CPU mỗi request, với độ linh hoạt cho các lần vượt ngưỡng hiếm gặp. [Giới hạn CPU của Workers](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)

## Redirect URL của Supabase Auth

| Môi trường | Site URL                                          | Redirect URL cho bản web mới                                    |
| ---------- | ------------------------------------------------- | --------------------------------------------------------------- |
| Local      | `http://localhost:5173`                           | `http://localhost:5173/auth/callback`                           |
| Preview    | `https://vact.vact-learning-platform.workers.dev` | `https://vact.vact-learning-platform.workers.dev/auth/callback` |

Local dùng Supabase CLI. Preview dùng project Supabase `fxiziqcyjjlahiawdlvj`. Production dùng project `uogwniymytyfmonfxaye`. Trước khi triển khai bản web mới, thêm đúng URL callback của môi trường vào **Authentication → URL Configuration → Redirect URLs**. Giữ URL `/login` cùng origin trong giai đoạn chuyển tiếp cho các bản web cũ. Dùng địa chỉ đầy đủ và không dùng wildcard.

`/login` bắt đầu đăng nhập. Google gọi `/auth/v1/callback` trên Supabase, rồi Supabase chuyển về `/auth/callback` của web. Trang này chờ phiên trước khi chuyển về `/`. Supabase có thể chuyển về Site URL khi địa chỉ yêu cầu nằm ngoài danh sách. [Supabase Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

### Đăng nhập Google

Tạo `apps/web/.env.development.local` với URL và publishable key của stack local từ `npx supabase@3.5.0 status`.

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=<local-publishable-key>
```

Tạo OAuth client loại **Web application** cho local trên Google Cloud. Thêm origin `http://localhost:5173` và callback `http://127.0.0.1:54321/auth/v1/callback`. Lưu thông tin của client vào `supabase/.env.local`.

```dotenv
SUPABASE_AUTH_EXTERNAL_GOOGLE_ENABLED=true
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=<local-google-client-id>
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=<local-google-client-secret>
SUPABASE_AUTH_EXTERNAL_GOOGLE_REDIRECT_URI=http://127.0.0.1:54321/auth/v1/callback
```

Khối `[auth.external.google]` trong `supabase/config.toml` tắt provider theo mặc định. Các biến trong `supabase/.env.local` bật provider cho stack local. Khi chỉnh Supabase hosted, dùng cấu hình riêng cho project đích để tránh áp dụng các biến local.

Khởi động lại Supabase local bằng `npx supabase@3.5.0 stop` rồi `npx supabase@3.5.0 start`. Khởi động lại Vite nếu vừa đổi cấu hình web. Mở `http://localhost:5173/login` và kiểm tra **Authentication → Users** trong Studio sau khi đăng nhập. [Supabase Google OAuth local](https://supabase.com/docs/guides/auth/social-sign-in/auth-google#local-development)

Khi build để deploy, đặt hai biến `VITE_` với URL và publishable key của project tương ứng trong `apps/web/.env.preview.local`. Các tệp cấu hình local được Git bỏ qua. Lưu Client Secret của Google trong Supabase Auth hoặc cấu hình local phía server.

## Kiểm tra

```sh
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm build
```

- `apps/web` chứa ứng dụng React.
- `apps/api` chứa Hono và cấu hình Wrangler.
- `packages/contracts` chứa schema Zod cho hợp đồng API.
- `supabase` chứa cấu hình và vị trí dành cho migration, seed và kiểm thử SQL.
