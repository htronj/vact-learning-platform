# Chạy hết một task bằng agent (`run-task`)

Quy trình này cho Claude Code (`/run-task T018`), Gemini CLI (`/run-task T018`) và Codex ("run-task T018") tự làm lần lượt các subtask của một task. Không ghi ID (`/run-task`, "run-task") thì agent tự chọn task kế tiếp bằng `pnpm task:next --auto`. Mỗi subtask có một nhánh và một PR. Agent tự merge subtask thường khi CI xanh và dừng ở subtask 🔒 hoặc khi gặp lỗi.

## Lệnh hỗ trợ

```sh
pnpm task:next T018                 # subtask kế tiếp chưa xong, hoặc DONE
pnpm task:next T018 --json          # id, tier, secured, effort, branch, remaining
pnpm task:next T018 --done T018.1   # coi T018.1 đã xong khi tracker-progress chưa kịp cập nhật
pnpm task:next --auto [--json]      # tự chọn task kế tiếp theo thứ tự milestone
pnpm task:prompt T018.1             # prompt triển khai, giống nút Copy Subtask Prompt
pnpm task:prompt T018.1 --review    # prompt review
pnpm task:prompt T018 --plan        # prompt lập kế hoạch cho cả task
```

`task:next` đọc tiến độ từ `origin/tracker-progress:docs/artifacts/progress.json`, hoặc từ `docs/artifacts/progress.json` khi nhánh đó chưa có. Chạy `git fetch origin tracker-progress` trước để có tiến độ mới nhất.

`task:next --auto` bỏ qua task chuẩn bị (`origin: "prep"`, nhóm Z) và task đã xong, chọn task đầu tiên theo thứ tự milestone có mọi dependency đã xong. Kết quả có thêm `warnings` (task 🔒 hoặc có subtask 🔒) và `skipped` (task bị bỏ qua vì dependency chưa xong, kèm lý do). Tiến độ chỉ gồm những gì `tracker-progress` ghi nhận từ PR đã merge. Nếu task được chọn thực ra đã làm trước khi có cơ chế này, dừng và báo người dùng thay vì làm lại.

## Vòng lặp cho mỗi subtask

Đặt `TASK` là ID của task, ví dụ `T018`. Nếu người dùng không ghi ID, chạy `pnpm task:next --auto --json` một lần ở đầu lượt, báo task được chọn cùng `warnings` và `skipped`, rồi đặt `TASK` bằng trường `taskId`. Một lượt chạy chỉ làm một task: khi task đó xong thì dừng, không tự chuyển sang task tiếp theo, trừ khi người dùng đã nói rõ số task hoặc cho phép làm tiếp. Lưu danh sách `DONE_IDS` gồm các subtask đã merge trong lượt chạy này.

1. `git switch main`, `git pull --ff-only` và `git fetch origin tracker-progress`. Dừng nếu cây làm việc có thay đổi chưa commit.
2. `pnpm task:next $TASK --json --done "$DONE_IDS"`. Nếu kết quả có `"done": true`, báo task đã xong và dừng.
3. Nếu `secured` là `true`, dừng ngay và báo người dùng: subtask 🔒 cần người làm có kinh nghiệm hoặc mentor review. Không tự làm tiếp.
4. `git switch -c <branch>` theo trường `branch`.
5. Đọc `pnpm task:prompt <ID>` và làm đúng phạm vi prompt. Nếu tier là `Complex`, lập kế hoạch ngắn trước khi sửa.
6. Chạy `pnpm lint`, `pnpm typecheck` và `pnpm test`. Khi đổi `supabase/`, chỉ chạy `npx supabase@3.5.0 db reset` và `npx supabase@3.5.0 test db` nếu người dùng đã xác nhận DB local có thể xóa. Nếu chưa xác nhận, ghi `Blocked` cho bước này. Nếu đổi schema, chạy `pnpm gen:types`.
7. Nếu kiểm tra lỗi, sửa tối đa 2 lần. Vẫn lỗi thì dừng và báo cáo.
8. Review độc lập bằng `pnpm task:prompt <ID> --review`:
   - Claude Code: giao prompt review cho một subagent riêng, subagent không sửa code.
   - Gemini CLI và Codex: nếu có agent khác thì nhờ agent đó review; nếu không, tự review theo prompt và ghi rõ là tự review trong PR.
   - Sửa mọi mục "Nghiêm trọng" rồi chạy lại bước 6.
9. Commit với message tiếng Anh ngắn. Không thêm `Co-Authored-By` hay dòng ghi công AI.
10. `git push -u origin <branch>`, rồi `gh pr create --base main --title "<type>(<scope>): <mô tả> (<ID>)"` với mô tả tiếng Việt theo `.github/pull_request_template.md` và khối bàn giao.
11. `gh pr checks <số PR> --watch`. Nếu CI đỏ, sửa trên cùng nhánh, tối đa 2 lần, rồi chờ lại.
12. Khi CI xanh: `gh pr merge <số PR> --squash --delete-branch`. Thêm `<ID>` vào `DONE_IDS` và quay lại bước 1.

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

Liệt kê từng subtask đã làm: ID, nhánh, số PR, kết quả CI, đã merge hay chưa. Nêu lý do dừng và bước tiếp theo.

## Chạy nền không cần IDE (tùy chọn)

`scripts/agent/run-task.ps1` chạy cùng vòng lặp bằng CLI:

```powershell
npm install -g @openai/codex @anthropic-ai/claude-code
codex login
claude
pwsh scripts/agent/run-task.ps1 T018 -Agent codex
pwsh scripts/agent/run-task.ps1 -Agent codex   # tự chọn task bằng task:next --auto
```

Script giao mỗi subtask cho CLI đã chọn bằng prompt trong tài liệu này và dừng theo cùng điều kiện. Mỗi lượt chạy dùng quota của gói đang đăng nhập.
