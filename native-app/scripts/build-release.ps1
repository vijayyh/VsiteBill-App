# Builds the signed release APK of the phone app (Windows, PowerShell).
#
#   powershell -ExecutionPolicy Bypass -File native-app\scripts\build-release.ps1
#
# Before running it (see native-app/README.md, "Building a release APK"):
#   1. Raise `version` and `versionCode` in native-app/app.config.ts.
#   2. In native-app/: npx expo prebuild --platform android --no-install
#   3. Copy to a short path outside OneDrive (inside OneDrive the C++ step fails):
#        robocopy <repo>\native-app C:\sv\native-app /MIR /XD .cxx build .gradle
#
# The signing key folder (siteverify-release.jks + PASSWORD.txt) is never in git. By default it is
# expected at <your user folder>\SiteVerify-android-signing; pass -KeyDir to use another place.
# The alias and password are read from PASSWORD.txt at build time and never printed.
# The APK ends up in C:\sv\native-app\android\app\build\outputs\apk\release\app-release.apk.

param(
    [string]$KeyDir = (Join-Path $env:USERPROFILE 'SiteVerify-android-signing'),
    [string]$BuildDir = 'C:\sv\native-app'
)

$ErrorActionPreference = 'Stop'
$passwordFile = Join-Path $KeyDir 'PASSWORD.txt'
$keystore = Join-Path $KeyDir 'siteverify-release.jks'
if (-not (Test-Path $passwordFile) -or -not (Test-Path $keystore)) {
    throw "Signing key not found in $KeyDir (needs siteverify-release.jks and PASSWORD.txt). See docs/HANDOVER.md."
}
if (-not (Test-Path (Join-Path $BuildDir 'android\gradlew.bat'))) {
    throw "No prebuilt app in $BuildDir. Run expo prebuild and robocopy first (see the top of this script)."
}

$lines = Get-Content $passwordFile
$alias = (($lines | Where-Object { $_ -match '^Key alias:' }) -replace '^Key alias:\s*', '').Trim()
$pass = (($lines | Where-Object { $_ -match '^Password' }) -replace '^Password[^:]*:\s*', '').Trim()
if (-not $alias -or -not $pass) { throw "Couldn't read the key alias and password from $passwordFile." }

$env:ORG_GRADLE_PROJECT_SITEVERIFY_STORE_FILE = $keystore
$env:ORG_GRADLE_PROJECT_SITEVERIFY_KEY_ALIAS = $alias
$env:ORG_GRADLE_PROJECT_SITEVERIFY_STORE_PASSWORD = $pass
$env:ORG_GRADLE_PROJECT_SITEVERIFY_KEY_PASSWORD = $pass
# robocopy /MIR deletes android\local.properties (prebuild doesn't make one), so name the SDK here.
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
# A release build must use the live API, never a local one.
Remove-Item Env:EXPO_PUBLIC_API_BASE -ErrorAction SilentlyContinue

Set-Location (Join-Path $BuildDir 'android')
# arm64 only (every phone from roughly the last eight years); 2 workers so a 7-8 GB PC copes.
# The options are quoted: unquoted, PowerShell splits -Pkotlin.compiler... at the first dot.
.\gradlew.bat assembleRelease '-PreactNativeArchitectures=arm64-v8a' '--max-workers=2' '-Pkotlin.compiler.execution.strategy=in-process' '-Porg.gradle.parallel=false' 2>&1 | Select-Object -Last 25
"GRADLE EXIT: $LASTEXITCODE"
