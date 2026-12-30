# Chạy một task bằng agent (`run-task`)

Dùng `run-task [TaskID]` trong Codex hoặc `/run-task [TaskID]` trong Claude Code và Gemini CLI. Mỗi lượt chỉ làm một task trừ khi người dùng cho phép làm thêm. Gộp 2–4 subtask liên tiếp chưa xong của cùng task vào một nhánh và một PR. Có thể làm riêng một subtask khi cần.

## Chọn nhóm

1. Dừng nếu cây làm việc chưa sạch. Chạy `git switch main`, `git pull --ff-only` và `git fetch origin tracker-progress` trước mỗi nhóm. `task:next` đọc `origin/tracker-progress:docs/artifacts/progress.json`, dự phòng bằng bản trong repo.
2. Nếu thiếu ID, chạy `pnpm task:next --auto --json` **một lần**. Báo `warnings` và `skipped`, giữ cố định `taskId` trả về. Lệnh tự chọn theo milestone, bỏ qua bài chuẩn bị, task đã xong và dependency chưa đủ. Dừng nếu `done` hoặc có bằng chứng task đã làm trước khi ghi tiến độ.
3. Giữ `DONE_IDS` gồm các ID đã merge trong lượt này. Bắt đầu mỗi nhóm với `GROUP_IDS` rỗng. Gọi `pnpm task:next <TaskID> --json`, thêm `--done` với danh sách `DONE_IDS` và `GROUP_IDS` cách nhau bằng dấu phẩy nếu có. Ví dụ sau khi chọn T018.1, gọi `pnpm task:next T018 --json --done T018.1`. Lặp lại với toàn bộ ID đã chọn cho đến khi đủ 4 hoặc cần dừng. Không tự tăng số ID hoặc suy từ `remaining`.
4. Với mỗi kết quả, kiểm tra `done` và `secured` **trước khi thêm**. Nếu hết việc hoặc gặp 🔒, chốt nhóm thường phía trước (nếu có) rồi dừng. Không làm, gộp hay bỏ qua mục 🔒. Báo ID cần người có kinh nghiệm hoặc mentor xử lý. Nếu hợp lệ, lưu ID, tier, effort và dùng `branch` của ID đầu tiên. `--done` khi chọn nhóm chỉ có hiệu lực trong lần gọi đó.

## Thực hiện một nhóm

1. Chạy `git switch -c <branch>`. Đọc `pnpm task:prompt <ID>` cho từng ID và thực hiện theo thứ tự. Với tier `Complex`, lập kế hoạch ngắn trước khi sửa. Trong `run-task`, dùng quy tắc nhóm và review ở đây thay cho hướng dẫn tách PR và chọn reviewer trong prompt đơn. Giữ nguyên phạm vi, tiêu chí nghiệm thu, kiểm thử và yêu cầu người duyệt của từng ID.
2. Chạy chung `pnpm lint`, `pnpm typecheck` và `pnpm test` cho nhóm cùng các kiểm tra riêng cần thiết. Khi đổi `supabase/`, chỉ chạy `npx supabase@3.5.0 db reset` và `npx supabase@3.5.0 test db` nếu đã xác nhận đúng DB local và người dùng cho phép xóa dữ liệu. Nếu chưa, ghi `Blocked`. Khi đổi schema, chạy `pnpm gen:types`.
3. Review toàn bộ diff theo tiêu chí từng ID. Chỉ gọi **một subagent** đọc và review cả nhóm nếu có tier `Complex` hoặc diff liên quan đến auth, RLS, chấm điểm hoặc migration. Dùng `pnpm task:prompt <ID> --review` cho các ID liên quan, không cho subagent sửa code. Nếu không có subagent, tự review và ghi rõ trong PR. Các nhóm khác tự xem diff, bỏ qua prompt review. Sửa mọi mục nghiêm trọng và chạy lại kiểm tra. Nếu kiểm tra local vẫn lỗi sau 2 lần sửa, dừng.
4. Commit ngắn bằng tiếng Anh, không thêm `Co-Authored-By` hay ghi công AI. Chạy `git push -u origin <branch>` và `gh pr create --base main`. Viết mô tả và bàn giao bằng tiếng Việt theo `.github/pull_request_template.md`. Kết thúc tiêu đề tiếng Anh bằng **đủ ID theo thứ tự** trong một cặp ngoặc, ví dụ `feat(web): add topic details (T018.1, T018.2, T018.3)`.
5. Kiểm tra lại danh sách ID trên PR và chạy `gh pr checks <số PR> --watch`. Nếu CI đỏ, sửa trên cùng nhánh tối đa 2 lần rồi chờ lại. Chỉ khi CI xanh và đủ phê duyệt bắt buộc mới chạy `gh pr merge <số PR> --squash --delete-branch`. Xác minh PR đã merge trước khi thêm toàn bộ `GROUP_IDS` vào `DONE_IDS`. Nếu chưa merge, dừng. Nếu còn việc và chưa gặp 🔒, quay lại chọn nhóm cho cùng task. Khi chạy qua script, kết thúc lượt CLI tại đây để script chọn nhóm tiếp theo.

## Điều kiện dừng

Agent dừng và báo người dùng khi:

- gặp subtask 🔒 hoặc task cần mentor review;
- kiểm tra local hoặc CI vẫn lỗi sau 2 lần sửa;
- thời gian một subtask vượt quá 2 lần effort ước tính;
- cần quyết định nằm ngoài phạm vi: đổi kiến trúc, quy tắc nghiệp vụ, ranh giới bảo mật, ý nghĩa schema hoặc hợp đồng công khai;
- thiếu đầu vào hoặc dependency mà prompt nêu.

## Không bao giờ

- force-push, `git reset --hard` trên nhánh đã push, hoặc sửa lịch sử `main`;
- xóa, bỏ qua hoặc làm yếu test để CI xanh;
- đổi ruleset, branch protection, secret hoặc cấu hình GitHub;
- reset DB không phải local, hoặc deploy;
- merge PR của subtask 🔒.

## Báo cáo cuối lượt

Liệt kê ID theo từng nhánh và PR, kết quả kiểm tra, trạng thái merge, lý do dừng và bước tiếp theo. GitHub Action `Task progress` ghi tiến độ sau merge, không cần cập nhật tracker trên trình duyệt.

## Chạy nền bằng CLI

Cần Git, pnpm, gh và CLI đã đăng nhập (`codex` hoặc `claude`). Mỗi nhóm dùng một lượt CLI và tiêu tốn quota của gói đang đăng nhập.

```powershell
pwsh scripts/agent/run-task.ps1 T018 -Agent codex
pwsh scripts/agent/run-task.ps1 -Agent claude -BatchSize 2 -MaxSubtasks 6
```

Không ghi ID để tự chọn task. `-BatchSize` giới hạn số ID mỗi PR (1–4, mặc định 4), `-MaxSubtasks` giới hạn tổng số ID trong lượt (mặc định 10). Script chọn nhóm, giao phần **Thực hiện một nhóm** cho CLI rồi kiểm tra PR trước khi tiếp tục.
