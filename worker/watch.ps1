<#
.SYNOPSIS
  Watch the Antigravity worker live: shows each step of the newest task as it happens
  (commands it runs, files it edits, what it says, failed checks it then fixes).
  Keeps running and switches to the next task by itself. Ctrl+C to stop.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File worker\watch.ps1
#>
$reports = Join-Path (Split-Path -Parent $PSScriptRoot) "worker\reports"
New-Item -ItemType Directory -Force -Path $reports | Out-Null
Write-Host "Watching the Antigravity worker (worker\reports\*.live.txt). Ctrl+C to stop." -ForegroundColor Cyan
$current = $null; $pos = 0
while ($true) {
  $newest = Get-ChildItem (Join-Path $reports "*.live.txt") -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($newest -and $newest.FullName -ne $current) {
    $current = $newest.FullName; $pos = 0
    Write-Host ""; Write-Host "===== $($newest.Name -replace '\.live\.txt$','') =====" -ForegroundColor Cyan
  }
  if ($current -and (Test-Path $current)) {
    $fs = [IO.File]::Open($current, 'Open', 'Read', 'ReadWrite')
    try {
      if ($fs.Length -lt $pos) { $pos = 0 }
      [void]$fs.Seek($pos, 'Begin')
      $sr = New-Object IO.StreamReader($fs, [Text.Encoding]::UTF8)
      $chunk = $sr.ReadToEnd(); $pos = $fs.Position
    } finally { $fs.Close() }
    foreach ($l in ($chunk -split "`r?`n")) {
      if (-not $l) { continue }
      $color = "Gray"
      if ($l -match 'failed|FAILED|TIMEOUT|denied') { $color = "Yellow" }
      elseif ($l -match '\] worker: ') { $color = "White" }
      elseif ($l -match 'finished: SUCCESS') { $color = "Green" }
      Write-Host $l -ForegroundColor $color
    }
  }
  Start-Sleep -Milliseconds 700
}
