# T013 — Xác minh Supabase JWT trong Hono

Đối chiếu [Word v2.2 §44, §52](reference/VACT_Learning_Platform_Tai_lieu_thiet_ke_v2_2.docx) và [task catalog T013](artifacts/tasks.json).

## Hợp đồng và cấu hình

- `GET /api/v1/auth/session` nhận `Authorization: Bearer <access_token>` và trả `{ userId }` sau khi xác minh. Dùng `requireBearer` cho các route cần danh tính. Mỗi route vẫn kiểm tra vai trò và quyền trên tài nguyên theo nghiệp vụ.
- Worker suy ra issuer `<SUPABASE_URL>/auth/v1` từ URL Supabase của môi trường. Audience mặc định là `authenticated`. Chỉ đặt `SUPABASE_AUTH_AUDIENCE` khi Auth phát hành access token với audience khác. Worker đọc JWKS tại `<issuer>/.well-known/jwks.json`.
- JWT phải có chữ ký `ES256` hoặc `RS256`, claim `exp` chưa hết hạn và claim `sub` là UUID hợp lệ. Danh tính đã xác minh được lưu trong Hono context dưới tên `userId`. JWKS được giữ theo isolate tối đa 10 phút, với cooldown 30 giây và timeout tải 5 giây.
- Thiếu token hoặc token không hợp lệ trả `401 UNAUTHORIZED` dạng Problem Details và `WWW-Authenticate`. Sự cố cấu hình hoặc tải JWKS trả `503 AUTH_UNAVAILABLE`. Route dùng `Cache-Control: no-store` và giữ `X-Request-Id`.

## Cách kiểm chứng

- Chạy `pnpm exec vitest run apps/api/src/auth-session.test.ts` để kiểm schema, OpenAPI, lỗi xác thực, cache JWKS, audience và các claim hoặc chữ ký không hợp lệ.
- Với Supabase preview hoặc local, lấy access token của tài khoản thử qua Auth, gọi route và so `userId` với ID tài khoản đó. Gọi lại khi thiếu header để xác nhận HTTP 401. Chỉ ghi HTTP status, thuật toán ký và kết quả so khớp. Xóa tài khoản thử sau phép kiểm.
- Đo CPU trên Worker thử cô lập bằng `pnpm --filter api exec wrangler tail <worker-name> --format json`. Lấy trường `cpuTime` của các request hợp lệ, ghi số mẫu, trung vị và giá trị lớn nhất. Tránh giữ log thô có request headers. Giới hạn Workers Free là 10 ms CPU mỗi request HTTP. Thời gian chờ JWKS qua mạng thuộc wall time. Báo mentor nếu phép đo áp sát giới hạn. [Cloudflare CPU limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)

## Kết quả kiểm chứng ngày 11/12/2026

| Mục    | Kết quả quan sát                                                                                                                               |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| T013.1 | Request thiếu Bearer token trả HTTP 401 trên Worker thử. Vitest kiểm thêm header sai định dạng và hợp đồng Problem Details.                    |
| T013.2 | Cả 10 request dùng token ES256 do Supabase preview cấp đều trả HTTP 200. Ca Vitest gửi hai request hợp lệ và quan sát một lần tải JWKS.        |
| T013.3 | Cả 10 response có `userId` trùng tài khoản thử. Vitest kiểm issuer, audience, `exp` và `sub`.                                                  |
| T013.4 | Vitest xác nhận HTTP 401 cho token hết hạn, sai issuer, sai audience, sai chữ ký và một số claim thiếu hoặc không hợp lệ.                      |
| T013.5 | `wrangler tail` ghi 10 mẫu `cpuTime` theo ms gồm `4, 1, 1, 1, 1, 1, 0, 1, 1, 0`. Trung vị 1 ms, cao nhất 4 ms, dưới ngưỡng Workers Free 10 ms. |

Sau khi khởi động lại, `pnpm typecheck`, lint, cả 24 ca Vitest và Wrangler build dry run đều qua. Supabase Auth trả HTTP 200 khi xóa tài khoản thử. Wrangler xác nhận đã xóa Worker thử. T013 vẫn cần review bảo mật trước khi merge.
