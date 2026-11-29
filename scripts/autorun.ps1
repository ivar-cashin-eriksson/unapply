<#
.SYNOPSIS
Work through the open GitHub issues with one fresh Claude Code session per task.

.DESCRIPTION
Each session starts with an empty context, reads docs/autonomous.md, takes one
issue (or resumes an unfinished one), logs it on the issue and exits. Everything a
session needs to know is in that file and the issues, so no context carries over
between tasks. Needs the GitHub CLI (gh), logged in.

The run stops when a session replies "ALL DONE", after -MaxSessions sessions, or
when sessions keep failing (for example because the usage limit is reached).
Paid API calls stay off in every session: UNAPPLY_ALLOW_API_CALLS is forced to 0.

Each session's output is written to its own log file in -LogDir.

.EXAMPLE
pwsh scripts/autorun.ps1
pwsh scripts/autorun.ps1 -MaxSessions 10 -Effort xhigh
pwsh scripts/autorun.ps1 -WaitForReset   # keep waiting for the usage limit to reset
#>
param(
    [int]$MaxSessions = 40,
    [string]$Model = "opus",
    [string]$Effort = "medium",
    # After a failed session: retry this many times, this many minutes apart.
    [int]$MaxRetries = 2,
    [int]$RetryMinutes = 10,
    # Keep retrying every 30 minutes instead, until the usage limit resets.
    [switch]$WaitForReset,
    [string]$LogDir = (Join-Path $env:USERPROFILE "unapply-autorun")
)

$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

# Node.js is installed per user; sessions need it on PATH for the frontend.
$node = Join-Path $env:LOCALAPPDATA "Programs\node\node-v26.13.1-win-x64"
if (Test-Path $node) { $env:Path = "$node;$env:Path" }
# Paid API calls stay off, whatever .env says (the CLI doesn't override set variables).
$env:UNAPPLY_ALLOW_API_CALLS = "0"
New-Item -ItemType Directory -Force $LogDir | Out-Null

# Tasks are GitHub issues, so sessions need gh, logged in.
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    # Installed per user with winget, but not on PATH in shells started before.
    $winget = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages\GitHub.cli_Microsoft.Winget.Source_8wekyb3d8bbwe\bin"
    if (Test-Path (Join-Path $winget "gh.exe")) { $env:Path = "$winget;$env:Path" }
}
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    throw "The GitHub CLI (gh) isn't installed: winget install --id GitHub.cli -e"
}
gh auth status *> $null
if ($LASTEXITCODE -ne 0) { throw "gh isn't logged in: run gh auth login" }

$prompt = @'
You are one session in an unattended run; the user is away and can't answer.
Read docs/autonomous.md and follow its ground rules exactly. Tasks are the open
GitHub issues; use the gh CLI.

Pick the task exactly as "Finding the task" in docs/autonomous.md says: never an
`idea` issue, nor one waiting for Ivar's review; `blocked` only once the block is
gone; then by level (`in-progress`, `approved`, `priority: high`, no priority label,
`priority: low`, `claude`), the oldest issue first within a level. Work on the issue
itself; never open a copy of it.

Do that one task completely: implement it, test it, and merge or leave it for
review as the table in "Where the work goes" says (Ivar's issues into `dev`, unless
labelled `review`; `claude` issues on their own `feat/claude/<task>` branch from
`dev`, pushed and labelled `review`; an issue Ivar labelled `approved` merged into
`dev` as "Merging an approved issue" says). Comment the log on the issue, then close
it if it was merged into `dev`. Then stop: the next task starts in a fresh session.

While you work, open `claude` issues for ideas of your own (features and
improvements, not only bugs), as "Claude's own issues" says. If no issue is left to
take, think of the next thing worth doing, open it as a `claude` issue and do it.
Only if you can't come up with anything you'd stand behind, reply with exactly:
ALL DONE
'@

$failures = 0
$session = 0
while ($session -lt $MaxSessions) {
    $session++
    $stamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
    $log = Join-Path $LogDir ("session_{0:d3}_{1}.log" -f $session, $stamp)
    Write-Host "[$(Get-Date -Format HH:mm)] session $session -> $log"

    claude -p $prompt --model $Model --effort $Effort `
        --permission-mode auto --permission-prompts none *> $log
    $exit = $LASTEXITCODE

    $tail = (Get-Content $log -Tail 30 -ErrorAction SilentlyContinue) -join "`n"
    if ($tail -match "ALL DONE") {
        Write-Host "Nothing left to do. Stopping."
        break
    }
    if ($exit -eq 0) {
        $failures = 0
        continue
    }

    # A failed session doesn't count towards -MaxSessions.
    $session--
    $failures++
    if ($WaitForReset) {
        Write-Host "Session failed (exit $exit). Waiting 30 minutes, then trying again."
        Start-Sleep -Seconds (30 * 60)
    }
    elseif ($failures -le $MaxRetries) {
        Write-Host "Session failed (exit $exit). Retry $failures of $MaxRetries in $RetryMinutes minutes."
        Start-Sleep -Seconds ($RetryMinutes * 60)
    }
    else {
        Write-Host "Session failed (exit $exit) $failures times in a row, probably the usage limit. Stopping."
        break
    }
}
Write-Host "Done. Logs: $LogDir. Progress: the comments on the GitHub issues."
