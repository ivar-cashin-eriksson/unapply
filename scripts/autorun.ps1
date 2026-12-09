<#
.SYNOPSIS
Work through the open GitHub issues with fresh Claude Code sessions, until none is
left or the usage limits are nearly used up.

.DESCRIPTION
The script picks the next issue by the rules in docs/autonomous.md, then runs one
step for it in a fresh `claude -p` session:

- an issue with a model label (fable, opus, sonnet, haiku): one session with that
  model, which plans and implements;
- an issue without a plan: a planning session (-PlanModel), then, on the next pass,
- an issue with a plan: an implementation session (-ImplementModel).

Usage: every session reports the 5-hour and weekly usage when it starts. When the
5-hour window is at -FiveHourStop or more, the script waits for it to reset and goes
on; when the weekly window is at -WeeklyStop or more, it stops. A session that starts
over a limit is stopped at once; the issue keeps `in-progress` and is resumed later.

Paid API calls stay off in every session: UNAPPLY_ALLOW_API_CALLS is forced to 0.
Each session's stream is written to its own log file in -LogDir, and one line per
session (cost, tokens, usage) to summary.csv there.

.EXAMPLE
pwsh scripts/autorun.ps1
pwsh scripts/autorun.ps1 -DryRun                 # show the queue, run nothing
pwsh scripts/autorun.ps1 -ImplementModel opus -Effort high
#>
param(
    [string]$PlanModel = "opus",
    [string]$ImplementModel = "sonnet",
    [string]$Effort = "medium",
    # Agentic turns per session; a session cut off here is resumed by the next one.
    [int]$MaxTurns = 150,
    # Usage as a fraction of each window (0.95 = 95 % used).
    [double]$FiveHourStop = 0.95,
    [double]$WeeklyStop = 0.90,
    # Sessions per issue in one run, so a task that never finishes can't loop forever.
    [int]$MaxSessionsPerIssue = 4,
    # Failed sessions in a row before the run stops.
    [int]$MaxFailures = 3,
    [int]$RetryMinutes = 10,
    # Plugins to turn off in the sessions; their hooks and instructions cost tokens.
    [string[]]$DisablePlugins = @("superpowers@synced"),
    # The only tools sessions get. Every tool's definition is resent on every turn, so
    # unused ones cost tokens; with these six a session starts at ~10k tokens, not ~27k.
    [string]$Tools = "Bash,Read,Edit,Write,Grep,Glob",
    [string]$LogDir = (Join-Path $env:USERPROFILE "unapply-autorun"),
    # The sessions' own worktree of the repository, so they never touch the folder Ivar
    # works in. It's created on the first run and reused (with its .venv and node_modules).
    [string]$Worktree = ((Split-Path $PSScriptRoot -Parent) + "-autorun"),
    # The end-to-end tests of the sessions use these ports and their own temporary
    # folder, so they can't clash with the e2e tests or servers run in the main folder.
    [int]$E2eApiPort = 8866,
    [int]$E2eWebPort = 5274,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$Repo = Split-Path $PSScriptRoot -Parent
Set-Location $Repo

$ModelLabels = @("fable", "opus", "sonnet", "haiku")
$AnyMarker = '<!--\s*autorun'
$PlanMarker = '<!--\s*autorun:plan\s*-->'
$ReviewMarker = '<!--\s*autorun:review\s*-->'

# Paid API calls stay off, whatever .env says (the CLI doesn't override set variables).
$env:UNAPPLY_ALLOW_API_CALLS = "0"
$env:UNAPPLY_E2E_API_PORT = "$E2eApiPort"
$env:UNAPPLY_E2E_WEB_PORT = "$E2eWebPort"
$env:UNAPPLY_E2E_DIR = Join-Path ([IO.Path]::GetTempPath()) "unapply-e2e-autorun"
New-Item -ItemType Directory -Force $LogDir | Out-Null

# --- Tools ------------------------------------------------------------------------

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
$Claude = (Get-Command claude -ErrorAction Stop).Source

$SettingsFile = Join-Path $LogDir "session-settings.json"
$plugins = [ordered]@{}
foreach ($name in $DisablePlugins) { $plugins[$name] = $false }
@{ enabledPlugins = $plugins } | ConvertTo-Json | Set-Content $SettingsFile -Encoding utf8

# --- Picking the task (docs/autonomous.md) ----------------------------------------

function Get-LatestActivity($Issue, $Pr) {
    # The newest comment or review on the issue and its pull request.
    $items = @()
    foreach ($c in @($Issue.comments)) { if ($c) { $items += [pscustomobject]@{ At = [datetime]$c.createdAt; Body = [string]$c.body } } }
    if ($Pr) {
        foreach ($c in @($Pr.comments)) { if ($c) { $items += [pscustomobject]@{ At = [datetime]$c.createdAt; Body = [string]$c.body } } }
        foreach ($r in @($Pr.reviews)) { if ($r -and $r.submittedAt) { $items += [pscustomobject]@{ At = [datetime]$r.submittedAt; Body = [string]$r.body } } }
    }
    $items | Sort-Object At | Select-Object -Last 1
}

$ClosedCache = @{}
function Test-IssueClosed([int]$Number) {
    if (-not $ClosedCache.ContainsKey($Number)) {
        $state = gh issue view $Number --json state --jq .state 2>$null
        $ClosedCache[$Number] = ($state -eq "CLOSED")
    }
    $ClosedCache[$Number]
}

function Get-Queue {
    # Open issues that can be worked on now, in the order docs/autonomous.md gives.
    $issues = gh issue list --state open --limit 300 --json number,title,labels,createdAt,body,comments | ConvertFrom-Json
    $prs = gh pr list --state open --limit 300 --json number,closingIssuesReferences,comments,reviews | ConvertFrom-Json
    $ClosedCache.Clear()

    $queue = foreach ($issue in $issues) {
        $labels = @($issue.labels | ForEach-Object name)
        if ($labels -contains "idea") { continue }

        $pr = $prs | Where-Object { @($_.closingIssuesReferences | ForEach-Object number) -contains $issue.number } | Select-Object -First 1
        $latest = Get-LatestActivity $issue $pr
        $ivarSpokeLast = $latest -and ($latest.Body -notmatch $AnyMarker)

        # Waiting for Ivar's review: handed over, and Ivar hasn't written since.
        if ($pr -and $latest -and $latest.Body -match $ReviewMarker) { continue }

        if ($labels -contains "blocked") {
            $unblocked = $ivarSpokeLast
            if (-not $unblocked -and $latest) {
                $waitsFor = [regex]::Matches($latest.Body, 'Blocked by #(\d+)') | ForEach-Object { [int]$_.Groups[1].Value }
                if ($waitsFor) { $unblocked = -not ($waitsFor | Where-Object { -not (Test-IssueClosed $_) }) }
            }
            if (-not $unblocked) { continue }
        }

        $level = if ($labels -contains "in-progress") { 0 }
        elseif ($labels -contains "agent") { 4 }
        elseif ($labels -contains "priority: high") { 1 }
        elseif ($labels -contains "priority: low") { 3 }
        else { 2 }

        $model = $ModelLabels | Where-Object { $labels -contains $_ } | Select-Object -First 1
        $hasPlan = ($issue.body -match $PlanMarker) -or [bool](@($issue.comments) | Where-Object { $_.body -match $PlanMarker })
        $step = if ($model) { "solo" } elseif ($hasPlan) { "implement" } else { "plan" }
        if (-not $model) { $model = if ($step -eq "plan") { $PlanModel } else { $ImplementModel } }

        [pscustomobject]@{
            Number = [int]$issue.number; Title = $issue.title; Level = $level
            CreatedAt = [datetime]$issue.createdAt; Step = $step; Model = $model
        }
    }
    @($queue | Sort-Object Level, CreatedAt)
}

# --- Usage ------------------------------------------------------------------------

$Usage = @{ Five = $null; FiveReset = $null; Week = $null; WeekReset = $null; Seen = $false }

function Update-Usage($Info) {
    $w = $Info.unifiedWindows
    if (-not $w) { return }
    if ($w.five_hour) {
        $Usage.Five = [double]$w.five_hour.utilization
        $Usage.FiveReset = [DateTimeOffset]::FromUnixTimeSeconds([long]$w.five_hour.resetsAt).LocalDateTime
        if ($w.five_hour.status -eq "rejected") { $Usage.Five = 1.0 }
    }
    if ($w.seven_day) {
        $Usage.Week = [double]$w.seven_day.utilization
        $Usage.WeekReset = [DateTimeOffset]::FromUnixTimeSeconds([long]$w.seven_day.resetsAt).LocalDateTime
        if ($w.seven_day.status -eq "rejected") { $Usage.Week = 1.0 }
    }
    $Usage.Seen = $true
}

function Get-UsageStop {
    # "weekly", "five_hour" or $null. A window whose reset has passed counts as fresh.
    $now = Get-Date
    if ($null -ne $Usage.Week -and $Usage.WeekReset -gt $now -and $Usage.Week -ge $WeeklyStop) { return "weekly" }
    if ($null -ne $Usage.Five -and $Usage.FiveReset -gt $now -and $Usage.Five -ge $FiveHourStop) { return "five_hour" }
    $null
}

function Format-Usage {
    $f = if ($null -ne $Usage.Five) { "{0:p0}" -f $Usage.Five } else { "?" }
    $w = if ($null -ne $Usage.Week) { "{0:p0}" -f $Usage.Week } else { "?" }
    "5h $f, week $w"
}

# --- Sessions ---------------------------------------------------------------------

function Get-Prompt($Task) {
    $intro = @"
You are one session in an unattended run; Ivar is away and can't answer. Read
docs/autonomous.md and follow its ground rules exactly, and mark everything you write
on GitHub as "Marking your comments" says. Use the gh CLI.
"@
    $ideas = 'While you work, open `agent` issues for your ideas as "Agents'' own issues" says.'
    $what = switch ($Task.Step) {
        "plan" { "Your step: plan issue #$($Task.Number), as ""Planning an issue"" says. Don't change code. Then stop." }
        "implement" { "Your step: implement issue #$($Task.Number) from its plan, as ""Implementing an issue"" says. $ideas Then stop: the script picks the next issue." }
        "solo" { "Your step: issue #$($Task.Number). No separate planning session runs for it: if it has no plan yet, plan it yourself and post the plan as ""Planning an issue"" says, then implement it as ""Implementing an issue"" says. $ideas Then stop: the script picks the next issue." }
    }
    "$intro`n$what"
}

function Invoke-Session([string]$Prompt, [string]$Model, [string]$Log) {
    $psi = [System.Diagnostics.ProcessStartInfo]::new($Claude)
    $arguments = @(
        "-p", $Prompt, "--model", $Model, "--effort", $Effort, "--max-turns", "$MaxTurns",
        "--output-format", "stream-json", "--verbose",
        "--permission-mode", "auto", "--permission-prompts", "none",
        "--settings", $SettingsFile,
        # Lean sessions: only $Tools, no skills, no MCP servers (connectors).
        "--tools", $Tools, "--disable-slash-commands", "--strict-mcp-config"
    )
    foreach ($a in $arguments) { $psi.ArgumentList.Add($a) }
    $psi.WorkingDirectory = $Worktree
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [Text.UTF8Encoding]::new($false)

    $out = [pscustomobject]@{ Result = $null; StoppedFor = $null; SawUsage = $false; ExitCode = $null; Stderr = "" }
    $process = [System.Diagnostics.Process]::Start($psi)
    $stderr = $process.StandardError.ReadToEndAsync()
    $writer = [IO.StreamWriter]::new($Log, $false, [Text.UTF8Encoding]::new($false))
    try {
        while ($null -ne ($line = $process.StandardOutput.ReadLine())) {
            $writer.WriteLine($line)
            if ($line -notmatch '"type":"(rate_limit_event|result)"') { continue }
            try { $evt = $line | ConvertFrom-Json -Depth 64 } catch { continue }
            if ($evt.type -eq "rate_limit_event") {
                Update-Usage $evt.rate_limit_info
                $out.SawUsage = $true
                $stop = Get-UsageStop
                if ($stop) {
                    $out.StoppedFor = $stop
                    $process.Kill($true)
                    break
                }
            }
            elseif ($evt.type -eq "result") { $out.Result = $evt }
        }
    }
    finally { $writer.Close() }
    $process.WaitForExit()
    $out.ExitCode = $process.ExitCode
    $out.Stderr = $stderr.Result
    if ($out.Stderr) { Add-Content $Log $out.Stderr }
    $out
}

function Write-Summary($Task, $Run, $Log) {
    $file = Join-Path $LogDir "summary.csv"
    $u = if ($Run.Result) { $Run.Result.usage } else { $null }
    [pscustomobject]@{
        Time = Get-Date -Format "yyyy-MM-dd HH:mm"; Issue = $Task.Number; Step = $Task.Step; Model = $Task.Model
        Exit = $Run.ExitCode; StoppedFor = $Run.StoppedFor
        Minutes = if ($Run.Result.duration_ms) { [math]::Round($Run.Result.duration_ms / 60000, 1) } else { $null }
        Turns = $Run.Result.num_turns; CostUsd = $Run.Result.total_cost_usd
        InputTokens = $u.input_tokens; CacheReadTokens = $u.cache_read_input_tokens
        CacheWriteTokens = $u.cache_creation_input_tokens; OutputTokens = $u.output_tokens
        FiveHour = $Usage.Five; Weekly = $Usage.Week; Log = (Split-Path $Log -Leaf)
    } | Export-Csv $file -Append -Encoding utf8
}

function Update-Checkout {
    # Give the session its own worktree (a separate folder, so nothing else switches its
    # branch or locks its .venv), on an up-to-date dev so it reads the latest
    # docs/autonomous.md; the session creates or checks out its issue's branch itself.
    # A worktree with uncommitted changes (a session that was cut off) is left as it
    # is for the next session to pick up.
    if (-not (Test-Path $Worktree)) {
        git -C $Repo fetch -q origin 2>&1 | Out-Null
        git -C $Repo worktree add --detach $Worktree origin/dev 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Couldn't create the worktree $Worktree." }
        Write-Host "    Created the worktree $Worktree."
    }
    if (git -C $Worktree status --porcelain) {
        Write-Host "    Uncommitted changes in the worktree: staying on $(git -C $Worktree branch --show-current)."
    }
    else {
        git -C $Worktree fetch -q origin 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) { git -C $Worktree switch -q --detach origin/dev 2>&1 | Out-Null }
        if ($LASTEXITCODE -ne 0) { Write-Host "    Couldn't update dev; going on from $(git -C $Worktree rev-parse --short HEAD)." }
    }
    # Its own dependencies; uv run creates the .venv by itself, the frontend needs npm.
    if (-not (Test-Path (Join-Path $Worktree "frontend
ode_modules"))) {
        Push-Location (Join-Path $Worktree "frontend")
        try { npm ci --no-audit --no-fund 2>&1 | Out-Null } finally { Pop-Location }
    }
}

function Wait-Until([datetime]$Time, [string]$Why) {
    $until = $Time.AddMinutes(2)
    Write-Host "[$(Get-Date -Format HH:mm)] $Why Waiting until $($until.ToString('ddd HH:mm'))."
    while ((Get-Date) -lt $until) { Start-Sleep -Seconds 60 }
}

# --- The run ----------------------------------------------------------------------

if ($DryRun) {
    $queue = Get-Queue
    if (-not $queue.Count) { Write-Host "No issue to work on."; return }
    $queue | Format-Table Number, Step, Model, Level, Title -AutoSize
    return
}

# Keep Windows from sleeping until the run ends (the screen may still turn off). Closing
# the lid can still put the laptop to sleep, depending on its power settings.
Add-Type -Namespace Autorun -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
[void][Autorun.Power]::SetThreadExecutionState([uint32]"0x80000001")   # ES_CONTINUOUS | ES_SYSTEM_REQUIRED

$sessionsPerIssue = @{}
$skipped = [System.Collections.Generic.HashSet[int]]::new()
$failures = 0
$count = 0
while ($true) {
    switch (Get-UsageStop) {
        "weekly" {
            Write-Host "Weekly usage is at $("{0:p0}" -f $Usage.Week) (stop at $("{0:p0}" -f $WeeklyStop)); it resets $($Usage.WeekReset.ToString('ddd HH:mm')). Stopping."
            return
        }
        "five_hour" { Wait-Until $Usage.FiveReset "5-hour usage is at $("{0:p0}" -f $Usage.Five)." }
    }

    $task = Get-Queue | Where-Object { -not $skipped.Contains($_.Number) } | Select-Object -First 1
    if (-not $task) { Write-Host "No issue left to work on. Stopping."; break }

    $sessionsPerIssue[$task.Number] = 1 + [int]$sessionsPerIssue[$task.Number]
    if ($sessionsPerIssue[$task.Number] -gt $MaxSessionsPerIssue) {
        Write-Host "Issue #$($task.Number) had $MaxSessionsPerIssue sessions in this run without finishing; skipping it."
        [void]$skipped.Add($task.Number)
        continue
    }

    $count++
    $stamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
    $log = Join-Path $LogDir ("{0}_issue-{1}_{2}.jsonl" -f $stamp, $task.Number, $task.Step)
    Write-Host "[$(Get-Date -Format HH:mm)] #$($task.Number) $($task.Step) ($($task.Model)): $($task.Title)"

    Update-Checkout
    $run = Invoke-Session (Get-Prompt $task) $task.Model $log
    Write-Summary $task $run $log
    $cost = if ($run.Result) { '${0:n2}' -f $run.Result.total_cost_usd } else { "-" }
    Write-Host "    done: exit $($run.ExitCode), $cost, $(Format-Usage)"

    if ($run.StoppedFor) { continue }   # the usage check at the top waits or stops

    if (-not $run.SawUsage) {
        Write-Host "The session reported no usage, so the limits can't be checked (a Claude Code update may have changed its output). Stopping; log: $log"
        break
    }

    $text = if ($run.Result) { [string]$run.Result.result } else { $run.Stderr }
    $failed = $run.ExitCode -ne 0 -or ($run.Result -and $run.Result.is_error -and $run.Result.subtype -ne "error_max_turns")
    if (-not $failed) { $failures = 0; continue }

    if ($text -match "requires usage credits") {
        Write-Host "    $($task.Model) needs usage credits on this plan; skipping #$($task.Number)."
        [void]$skipped.Add($task.Number)
        continue
    }
    if ($text -match "hit your (session|weekly)? ?limit|usage limit") {
        # Hit a limit before the threshold (another Claude session may share the plan).
        if ($text -match "weekly") { Write-Host "Weekly limit reached: $text Stopping."; break }
        $Usage.Five = 1.0
        if (-not $Usage.FiveReset -or $Usage.FiveReset -lt (Get-Date)) { $Usage.FiveReset = (Get-Date).AddMinutes(30) }
        continue
    }

    $failures++
    $sessionsPerIssue[$task.Number]--   # a crash isn't the task's fault
    if ($failures -ge $MaxFailures) {
        Write-Host "$failures sessions failed in a row. Stopping; last log: $log"
        break
    }
    Write-Host "    Session failed: $($text -replace '\s+', ' '). Retrying in $RetryMinutes minutes."
    Start-Sleep -Seconds ($RetryMinutes * 60)
}
Write-Host "Done after $count sessions. Logs and summary.csv: $LogDir. Progress: the GitHub issues and pull requests."
