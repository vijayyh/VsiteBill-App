# Offers a new version of the phone app to everyone, inside the app (Windows, PowerShell).
#
#   powershell -ExecutionPolicy Bypass -File native-app\scripts\publish-update.ps1 -Apk native-app\SiteVerify-Beta-2.10.2.apk -Notes "What's new, in one short sentence."
#
# Before running it: upload the APK to a GitHub release of this repository. The tag must be app-<version>
# (app-2.10.2) and the file keeps its name, SiteVerify-Beta-<version>.apk.
#
# The script checks the APK (signed with the SiteVerify key, for phones, already uploaded and the same
# size there) and writes frontend/public/app-update.json. Phones see the update once that file is
# committed, pushed to main and live. To take an update back, push the previous app-update.json again.

param(
    [Parameter(Mandatory = $true)][string]$Apk,
    [string]$Notes = ''
)

$ErrorActionPreference = 'Stop'
$project = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$file = Get-Item $Apk

$sdks = @((Join-Path $env:LOCALAPPDATA 'Android\Sdk'))
$sdks += Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Packages') -Directory -Filter 'Claude_*' -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'LocalCache\Local\Android\Sdk' }
$sdk = $sdks | Where-Object { Test-Path (Join-Path $_ 'build-tools') } | Select-Object -First 1
if (-not $sdk) { throw 'Android SDK not found: install it with Android Studio.' }
$tools = Get-ChildItem (Join-Path $sdk 'build-tools') -Directory | Sort-Object { [version]($_.Name -replace '[^0-9.].*$', '') } | Select-Object -Last 1 -ExpandProperty FullName
if (-not $env:JAVA_HOME) {
    $candidates = @('C:\Program Files\Android\Android Studio\jbr')
    $candidates += Get-ChildItem (Join-Path $env:USERPROFILE '.jdks') -Recurse -Depth 1 -Directory -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }
    $env:JAVA_HOME = $candidates | Where-Object { Test-Path (Join-Path $_ 'bin\java.exe') } | Select-Object -First 1
}

$about = (& (Join-Path $tools 'aapt2.exe') dump badging $file.FullName) -join "`n"
if ($about -notmatch "package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'") { throw "Couldn't read $($file.Name)." }
$appId, $code, $version = $Matches[1], [int]$Matches[2], $Matches[3]
if ($about -notmatch "native-code:.*'arm64-v8a'") { throw 'This APK is not for phones (no arm64-v8a): it is the emulator version.' }
$certificates = (& (Join-Path $tools 'apksigner.bat') verify --print-certs $file.FullName) -join "`n"
if ($certificates -notmatch 'SHA-256 digest: b0811a73[0-9a-f]+ffea17c') { throw 'This APK is not signed with the SiteVerify key: phones would refuse it.' }

$url = "https://github.com/vijayyh/VsiteBill-App/releases/download/app-$version/$($file.Name)"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
try { $there = Invoke-WebRequest $url -Method Head -UseBasicParsing } catch { throw "Not uploaded yet: $url" }
if ([long]"$($there.Headers['Content-Length'])" -ne $file.Length) { throw "The uploaded file is a different size from $($file.Name): upload it again." }

$release = [ordered]@{
    appId = $appId; versionCode = $code; version = $version; url = $url; size = $file.Length
    sha256 = (Get-FileHash $file.FullName -Algorithm SHA256).Hash.ToLower(); notes = $Notes
}
$target = Join-Path $project 'frontend\public\app-update.json'
[IO.File]::WriteAllText($target, (($release | ConvertTo-Json) + "`n"), (New-Object Text.UTF8Encoding $false))
"Version $version (code $code) is ready to offer: commit and push frontend/public/app-update.json."
