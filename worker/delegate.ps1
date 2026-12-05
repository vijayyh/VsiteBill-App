<#
.SYNOPSIS
  Hand a task brief to the Antigravity CLI worker (agy, headless) and follow it live.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File worker\delegate.ps1 worker\tasks\01_name.md
  powershell -ExecutionPolicy Bypass -File worker\delegate.ps1 worker\tasks\01_name_fix1.md -Continue
  powershell -ExecutionPolicy Bypass -File worker\delegate.ps1 worker\tasks\02_name.md -Level low
.NOTES
  Runs from the project root: agy -p "<brief>" --output-format stream-json --model gemini-4-hydrogen-<Level>
  worker\reports\<brief>.live.txt     readable step-by-step log (watch it with worker\watch.ps1)
  worker\reports\<brief>.jsonl        raw events          worker\reports\<brief>.log   agy's stderr
  worker\reports\<brief>.result.json  final result (conversation id, status, tokens)
  worker\reports\<brief>_summary.md   the worker's own report (AGENTS.md "Report")
  -Continue resumes the worker's previous conversation (newest .result.json) for a fix round.
#>
param(
  [Parameter(Mandatory = $true, Position = 0)][string]$Brief,
  [switch]$Continue,
  [ValidateSet("low", "medium", "high", "xhigh")][string]$Level = "medium",
  [int]$TimeoutMinutes = 40
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$utf8 = New-Object Text.UTF8Encoding $false

$briefPath = (Resolve-Path $Brief).Path
$name = [IO.Path]::GetFileNameWithoutExtension($briefPath)
$relBrief = $briefPath.Substring($Root.Length).TrimStart('\', '/') -replace '\\', '/'
$text = [IO.File]::ReadAllText($briefPath, [Text.Encoding]::UTF8)
$reports = Join-Path $Root "worker\reports"
New-Item -ItemType Directory -Force -Path $reports | Out-Null
$jsonl = Join-Path $reports "$name.jsonl"
$log = Join-Path $reports "$name.log"
$live = Join-Path $reports "$name.live.txt"
$resultFile = Join-Path $reports "$name.result.json"
$summary = Join-Path $reports "${name}_summary.md"
foreach ($f in @($jsonl, $log, $live, $resultFile)) { [IO.File]::WriteAllText($f, "", $utf8) }

function Say([string]$line) {
  $l = "[" + (Get-Date).ToString("HH:mm:ss") + "] " + $line
  Write-Host $l
  [IO.File]::AppendAllText($live, $l + "`r`n", $utf8)
}
function Short([string]$s, [int]$n = 160) {
  if (-not $s) { return "" }
  $s = ($s -replace '\s+', ' ').Trim()
  if ($s.Length -gt $n) { return $s.Substring(0, $n) + " ..." } else { return $s }
}
function Describe($params) {
  if ($null -eq $params) { return "" }
  foreach ($k in @("CommandLine", "TargetFile", "AbsolutePath", "File", "Path", "DirectoryPath", "SearchPath", "Query", "Url", "Pattern")) {
    $v = $params.$k
    if ($v) { return Short ([string]$v) 160 }
  }
  return Short ($params | ConvertTo-Json -Compress -Depth 3) 160
}

# Windows command-line quoting (CommandLineToArgvW rules), so quotes/backslashes in the brief survive
function Quote-Arg([string]$s) {
  if ($s -notmatch '[\s"]' -and $s.Length -gt 0) { return $s }
  $sb = New-Object Text.StringBuilder; [void]$sb.Append('"'); $bs = 0
  foreach ($ch in $s.ToCharArray()) {
    if ($ch -eq '\') { $bs++; continue }
    if ($ch -eq '"') { [void]$sb.Append('\' * ($bs * 2 + 1)); [void]$sb.Append('"'); $bs = 0; continue }
    if ($bs) { [void]$sb.Append('\' * $bs); $bs = 0 }
    [void]$sb.Append($ch)
  }
  if ($bs) { [void]$sb.Append('\' * ($bs * 2)) }
  [void]$sb.Append('"'); return $sb.ToString()
}

$prompt = "Your brief is $relBrief (full text below). Follow AGENTS.md: do the work, run the checks and fix " +
  "your own mistakes in a loop until they pass, then write worker/reports/${name}_summary.md.`n`n" + $text
$model = "gemini-4-hydrogen-$Level"
$agyArgs = @("-p", $prompt, "--output-format", "stream-json", "--model", $model, "--print-timeout", "$($TimeoutMinutes)m")
if ($Continue) {
  $last = Get-ChildItem (Join-Path $reports "*.result.json") -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -ne $resultFile -and $_.Length -gt 0 } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  $cid = $null
  if ($last) { try { $cid = (Get-Content $last.FullName -Raw | ConvertFrom-Json).conversation_id } catch {} }
  if ($cid) { $agyArgs += @("--conversation", $cid); Say "continuing worker conversation $cid (from $($last.Name))" }
  else { $agyArgs += "--continue"; Say "continuing the most recent worker conversation" }
}

$psi = New-Object Diagnostics.ProcessStartInfo
$psi.FileName = (Get-Command agy).Source
$psi.Arguments = ($agyArgs | ForEach-Object { Quote-Arg $_ }) -join ' '
$psi.WorkingDirectory = $Root
$psi.UseShellExecute = $false
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.StandardOutputEncoding = [Text.Encoding]::UTF8
$psi.StandardErrorEncoding = [Text.Encoding]::UTF8
$p = New-Object Diagnostics.Process; $p.StartInfo = $psi
$t0 = Get-Date
Say "task $name  (model $model, timeout $TimeoutMinutes min)"
[void]$p.Start()
$errTask = $p.StandardError.ReadToEndAsync()

$announced = @{}; $buf = ""; $result = $null; $fails = 0
$deadline = (Get-Date).AddMinutes($TimeoutMinutes + 2)   # hard stop a little after agy's own --print-timeout
$pending = $p.StandardOutput.ReadLineAsync()
while ($true) {
  if (-not $pending.Wait(1000)) {
    if ((Get-Date) -gt $deadline) { try { $p.Kill() } catch {}; Say "TIMEOUT: worker stopped after $TimeoutMinutes min"; break }
    continue
  }
  $line = $pending.Result
  if ($null -eq $line) { break }
  $pending = $p.StandardOutput.ReadLineAsync()
  [IO.File]::AppendAllText($jsonl, $line + "`n", $utf8)
  try { $ev = $line | ConvertFrom-Json } catch { continue }
  if ($ev.event -eq "init") {
    Say "worker started (conversation $($ev.conversation_id))"
  } elseif ($ev.event -eq "step_update") {
    $s = $ev.step_update
    if ($s.step_type -eq "tool") {
      if (-not $announced.ContainsKey($s.step_index)) {
        $announced[$s.step_index] = $true
        Say ("  > " + $s.tool_name + "  " + (Describe $s.tool_info.parameters))
      }
      if ($s.state -eq "DONE") {
        $out = [string]$s.tool_info.output
        if ($out -match 'exited with code (\d+)' -and $Matches[1] -ne '0') { $fails++; Say "    command failed (exit $($Matches[1])); the worker will look at why" }
      } elseif ($s.state -ne "ACTIVE") { Say "    $($s.state)" }
    } elseif ($s.step_type -eq "agent_response") {
      if ($s.text_delta) { $buf += $s.text_delta }
      if ($s.state -eq "DONE") {
        if ($buf.Trim()) { Say ("worker: " + (Short $buf 700)) }
        $buf = ""
      }
    }
  } elseif ($ev.event -eq "result") {
    $result = $ev.result
  }
}
$p.WaitForExit()
[IO.File]::WriteAllText($log, $errTask.Result, $utf8)
$mins = [math]::Round(((Get-Date) - $t0).TotalMinutes, 1)
if ($result) {
  [IO.File]::WriteAllText($resultFile, ($result | ConvertTo-Json -Depth 5), $utf8)
  Say "finished: $($result.status) in $mins min, $($result.usage.total_tokens) worker tokens, $fails failed commands along the way"
} else {
  Say "finished without a result (exit code $($p.ExitCode), $mins min); see $log"
}
if ($errTask.Result -match 'soft-denied|denied') { Say "NOTE: a permission was denied; see $log" }
Write-Host ""
if (Test-Path $summary) {
  Write-Host "----- worker summary ($summary) -----"
  Get-Content $summary -Encoding UTF8 | ForEach-Object { Write-Host $_ }
} else {
  Write-Host "summary: (missing) $summary"
}
exit $p.ExitCode
