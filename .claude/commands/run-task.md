---
description: Chạy lần lượt các subtask của một task V-ACT đến khi xong hoặc phải dừng
argument-hint: [TaskID, ví dụ T018; bỏ trống để tự chọn]
---

Chạy quy trình trong `docs/agent/run-task.md` cho task `$ARGUMENTS`. Nếu không có ID, tự chọn task bằng `pnpm task:next --auto --json` như tài liệu mô tả và chỉ làm một task trong lượt này. Đọc toàn bộ tài liệu đó trước khi bắt đầu và làm đúng từng bước, kể cả điều kiện dừng.

Dùng một subagent riêng cho bước review độc lập (prompt từ `pnpm task:prompt <ID> --review`). Báo cáo bằng tiếng Việt.
