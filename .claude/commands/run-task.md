---
description: Chạy lần lượt các subtask của một task V-ACT đến khi xong hoặc phải dừng
argument-hint: <TaskID, ví dụ T018>
---

Chạy quy trình trong `docs/agent/run-task.md` cho task `$ARGUMENTS`. Đọc toàn bộ tài liệu đó trước khi bắt đầu và làm đúng từng bước, kể cả điều kiện dừng.

Dùng một subagent riêng cho bước review độc lập (prompt từ `pnpm task:prompt <ID> --review`). Báo cáo bằng tiếng Việt.
