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

Tạo `apps/api/.dev.vars` (được Git bỏ qua). Lấy URL và khóa publishable local từ `npx supabase@3.5.0 status`.

```dotenv
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_PUBLISHABLE_KEY=<local-publishable-key>
API_DOCS_ENABLED=true
```

Chạy `pnpm --filter api dev`. Trang chủ đọc dữ liệu qua `/api/v1/preview/examples`. Swagger UI ở `/api/v1/docs` khi bật `API_DOCS_ENABLED`.

Để triển khai lại preview, dùng tài khoản Cloudflare được cấp quyền và cấu hình `env.preview` trong Wrangler. Nếu cần cập nhật khóa, chạy `pnpm --filter api exec wrangler secret put SUPABASE_PUBLISHABLE_KEY --env preview` và nhập khóa publishable của Supabase preview. Sau đó chạy `pnpm --filter api exec wrangler deploy --env preview`. Supabase preview chỉ nạp dữ liệu minh họa từ `supabase/seed.preview.sql`.

### Kiểm chứng preview T009

- [Worker preview](https://vact-learning-platform-preview.vact-learning-platform.workers.dev/) hiển thị cả hai bản ghi Supabase trên trang chủ ở 1280 px và 390 px. Tải trực tiếp `/exam/1` mở đúng phòng thi, asset trả `304` khi gửi lại ETag và API sai tuyến trả `404 application/problem+json`.
- [Swagger UI preview](https://vact-learning-platform-preview.vact-learning-platform.workers.dev/api/v1/docs) gọi `/api/v1/health` và `/api/v1/preview/examples`, cả hai trả `200`. Quyền `anon` chỉ đọc view minh họa và không đọc được bảng gốc hoặc hồ sơ.
- Supabase CLI khởi tạo một DB local tạm và áp dụng đủ hai migration cùng hai tệp seed. DB có hai hồ sơ giả, hai bản ghi minh họa và RLS đang bật trên bảng `core.preview_examples`.
- Ngày 05/12/2026, `wrangler tail --env preview --format json` ghi nhận CPU lần lượt `15, 9, 2, 2, 2, 2 ms` cho sáu request đọc dữ liệu, mỗi request trả `200`. Cloudflare công bố giới hạn Workers Free là 10 ms CPU mỗi request, với độ linh hoạt cho các lần vượt ngưỡng hiếm gặp. [Giới hạn CPU của Workers](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)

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
