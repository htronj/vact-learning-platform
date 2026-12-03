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

Vite chuyển tiếp `/api/*` đến Wrangler. Các trang đăng nhập, chuyên đề, phòng thi, giáo viên và quản trị hiện chỉ có khung điều hướng. Supabase local sẽ được cấu hình cùng migration baseline ở T008.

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
