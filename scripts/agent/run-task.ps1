<#
.SYNOPSIS
  Runs one V-ACT task in batches of up to four consecutive unsecured subtasks.
.DESCRIPTION
  Follows docs/agent/run-task.md. Each batch uses one CLI call, branch and PR.
  Requires git, gh, pnpm and the selected agent CLI on PATH.
.EXAMPLE
  pwsh scripts/agent/run-task.ps1 T018 -Agent codex -BatchSize 3
.EXAMPLE
  pwsh scripts/agent/run-task.ps1 -Agent claude
#>
param(
  [ValidatePattern('^(T\d{3}|Z\.\d+)?$')][string]$TaskId = '',
  [ValidateSet('codex', 'claude')][string]$Agent = 'codex',
  [int]$MaxSubtasks = 10,
  [ValidateRange(1, 4)][int]$BatchSize = 4
)

$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..\..')

if (-not (Get-Command $Agent -ErrorAction SilentlyContinue)) {
  throw "$Agent CLI is not on PATH. See docs/agent/run-task.md."
}

function Invoke-TaskCommand {
  param([string]$Command, [string[]]$Arguments)
  & $Command @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Command failed (exit $LASTEXITCODE)." }
}

$done = @()
while ($done.Count -lt $MaxSubtasks) {
  if (Invoke-TaskCommand git @('status', '--porcelain', '--untracked-files=no')) { throw 'Working tree has uncommitted changes.' }
  Invoke-TaskCommand git @('switch', 'main')
  Invoke-TaskCommand git @('pull', '--ff-only')
  Invoke-TaskCommand git @('fetch', 'origin', 'tracker-progress')

  $batch = @()
  $skipIds = $done
  $limit = [Math]::Min($BatchSize, $MaxSubtasks - $done.Count)
  while ($batch.Count -lt $limit) {
    # Only this lookup treats the proposed batch as done.
    $nextArgs = @('--silent', 'task:next', '--json')
    if ($TaskId) { $nextArgs += $TaskId } else { $nextArgs += '--auto' }
    if ($skipIds.Count) { $nextArgs += @('--done', ($skipIds -join ',')) }
    $next = Invoke-TaskCommand pnpm $nextArgs | ConvertFrom-Json
    if ($next.done) { break }
    if (-not $TaskId) {
      foreach ($warning in $next.warnings) { Write-Host "Cảnh báo: $warning" }
      foreach ($skip in $next.skipped) { Write-Host "Bỏ qua $($skip.taskId): $($skip.reason)" }
      $TaskId = $next.taskId
      Write-Host "Tự chọn task $TaskId. Lượt này chỉ làm task này."
    }
    if (-not $next.id -or $next.taskId -ne $TaskId -or $next.id -in $skipIds -or $null -eq $next.secured) {
      throw "Unexpected task:next result for $TaskId."
    }
    if ($next.secured) { break }
    $batch += $next
    $skipIds += $next.id
  }

  if ($batch.Count) {
    $branch = $batch[0].branch
    $ids = $batch.id -join ', '
    $tiers = $batch.tier -join ', '
    Write-Host "== $ids · $tiers =="
    $instruction = "Đọc docs/agent/run-task.md, chỉ thực hiện mục 'Thực hiện một nhóm' cho ($ids), tier tương ứng $tiers. " +
      "Dùng nhánh $branch và một PR có tiêu đề kết thúc bằng ($ids). Không chọn thêm ID. " +
      'Chỉ dùng một subagent review khi có tier Complex hoặc thay đổi auth, RLS, chấm điểm hay migration. ' +
      'Còn lại tự xem diff. Tuân thủ điều kiện dừng và báo cáo cuối lượt.'

    if ($Agent -eq 'codex') { codex exec --full-auto $instruction }
    else { claude -p $instruction }
    if ($LASTEXITCODE -ne 0) { throw "$Agent dừng ở $ids (exit $LASTEXITCODE)." }

    $prArgs = @('pr', 'list', '--base', 'main', '--head', $branch, '--state', 'all', '--limit', '1', '--json', 'state,title')
    $pr = Invoke-TaskCommand gh $prArgs | ConvertFrom-Json
    if ($pr.state -ne 'MERGED' -or -not $pr.title.EndsWith("($ids)")) {
      Write-Host "Chưa xác minh được PR đã merge với đủ ID ($ids). Dừng để người dùng kiểm tra."
      break
    }
    $done += $batch.id
  }

  if ($next.secured) { Write-Host "$($next.id) là subtask 🔒: dừng để người làm có kinh nghiệm hoặc mentor xử lý."; break }
  if ($next.done) { Write-Host 'Không còn subtask nào để làm.'; break }
}

Write-Host "Đã merge: $($done -join ', ')"
