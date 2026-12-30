# Kiểm khả năng đọc phòng thi (T033.7)

Chạy smoke test với đề mẫu ở viewport 1280 × 800 và 320 × 640.

```sh
pnpm exec playwright install chromium
pnpm exec playwright test --config tests/e2e/playwright.config.mjs
```

Test mở `/exam/sample`, kiểm đoạn đọc, công thức, hình, bảng và tràn ngang.
Sau đó xác nhận luồng chọn phương án bằng bàn phím hoặc chạm, chuyển câu
và nộp bài.
Đề mẫu không cần đăng nhập, kết nối Supabase hay chấm điểm.

Để dùng Chrome hoặc Edge đã cài, đặt biến
`VACT_E2E_CHROMIUM_CHANNEL` thành `chrome` hoặc `msedge`.

## Phạm vi lần kiểm thử T033.7

Theo yêu cầu tự kiểm thử, lượt này dùng Playwright với đề mẫu 12 câu
trên Chromium và viewport điện thoại giả lập. Chưa có dữ liệu từ hai
người dùng điện thoại thật theo tiêu chí ban đầu của roadmap.
