<#
.SYNOPSIS
  Runs every subtask of a V-ACT task with a headless agent CLI.
.DESCRIPTION
  Follows docs/agent/run-task.md: one branch and one PR per subtask, merge when CI
  is green, stop at secured subtasks or on failure. Requires the codex or claude
  CLI, gh and pnpm on PATH.
.EXAMPLE
  pwsh scripts/agent/run-task.ps1 T018 -Agent codex
.EXAMPLE
  pwsh scripts/agent/run-task.ps1 -Agent codex   # picks the task with task:next --auto
#>
param(
  [ValidatePattern('^(T\d{3}|Z\.\d+)?$')][string]$TaskId = '',
  [ValidateSet('codex', 'claude')][string]$Agent = 'codex',
  [int]$MaxSubtasks = 10
)

$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..\..')

if (-not (Get-Command $Agent -ErrorAction SilentlyContinue)) {
  throw "$Agent CLI is not on PATH. See docs/agent/run-task.md."
}

if (-not $TaskId) {
  git fetch origin tracker-progress 2>$null | Out-Null
  $auto = pnpm --silent task:next --auto --json | ConvertFrom-Json
  if ($auto.done) { Write-Host 'Không còn task nào để làm.'; exit 0 }
  foreach ($warning in $auto.warnings) { Write-Host "Cảnh báo: $warning" }
  foreach ($skip in $auto.skipped) { Write-Host "Bỏ qua $($skip.taskId): $($skip.reason)" }
  $TaskId = $auto.taskId
  Write-Host "Tự chọn task $TaskId. Lượt này chỉ làm task này."
}

$done = @()
for ($i = 0; $i -lt $MaxSubtasks; $i++) {
  if (git status --porcelain --untracked-files=no) { throw 'Working tree has uncommitted changes.' }
  git switch main | Out-Null
  git pull --ff-only | Out-Null
  git fetch origin tracker-progress 2>$null | Out-Null

  $nextArgs = @('--silent', 'task:next', $TaskId, '--json')
  if ($done) { $nextArgs += @('--done', ($done -join ',')) }
  $next = pnpm @nextArgs | ConvertFrom-Json
  if ($next.done) { Write-Host "${TaskId}: tất cả subtask đã xong."; break }
  if ($next.secured) { Write-Host "$($next.id) là subtask 🔒: dừng để người làm có kinh nghiệm hoặc mentor xử lý."; break }

  Write-Host "== $($next.id) · $($next.title) · $($next.tier) =="
  $instruction = "Đọc docs/agent/run-task.md và chỉ làm bước 4 đến 12 cho subtask $($next.id), nhánh $($next.branch). " +
    'Tuân thủ điều kiện dừng. Không thêm dòng ghi công AI. Kết thúc bằng khối bàn giao.'

  if ($Agent -eq 'codex') { codex exec --full-auto $instruction }
  else { claude -p $instruction }
  if ($LASTEXITCODE -ne 0) { throw "$Agent dừng ở $($next.id) (exit $LASTEXITCODE)." }

  $merged = gh pr list --state merged --head $next.branch --json number --jq 'length'
  if ($merged -ne '1') { Write-Host "$($next.id) chưa được merge: dừng để người dùng xem PR."; break }
  $done += $next.id
}

Write-Host "Đã merge: $($done -join ', ')"
