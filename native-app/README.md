# SiteVerify native app (React Native + Expo)

A real native mobile app for SiteVerify, built with **React Native** (Expo SDK 57, TypeScript, Expo
Router). It replaces the browser-based Android app in `../android` (a Trusted Web Activity that
opens the website in Chrome) with native screens, native navigation and native device features,
while looking and behaving like the website screen for screen.

It talks to the **same backend API** (`backend/`, live at `https://vsitebill-api.onrender.com`).
Nothing in the backend or the website changed for it.

> Status: built and verified screen by screen against the web app on an Android emulator; in the
> `main` branch since 2026-10-07. Release APKs (beta variant) have been handed out since 2.1.0;
> the latest is 2.6.0 (code 116, 2026-11-14).

## Two variants

| Variant | App name | App id | Use |
|---|---|---|---|
| beta (default) | SiteVerify Beta | `in.sustaniq.siteverify.beta` | Installs **next to** the current app, for side-by-side testing |
| production (`APP_VARIANT=production`) | SiteVerify | `in.sustaniq.siteverify` | Installs **over** the current Android app (same id, same signing key, higher versionCode 100) |

Version `2.6.0`, versionCode `116` (the browser-based app is at 1.0.1, code 2).

## What's where

| Path | What it is |
|---|---|
| `app.config.ts` | App name, id, icons, splash, permissions, variants. Native settings live here. |
| `src/app/` | Screens. Every file is a route (Expo Router): `index` (welcome), `login`, `forgot-password`, and one folder per role (`supervisor/`, `accountant/`, `admin/`), each with `(tabs)/` for the bottom-bar screens. |
| `src/components/` | Shared UI: buttons, fields, cards, headers, bottom bar, photo viewer, opening splash, frosted glass (`Frost.tsx`). |
| `src/screens/` | Screens shared by all roles (Alerts, Profile). |
| `src/lib/` | API client, login session, offline upload queue (SQLite + files), photo shrinking, alerts polling, theme (colours and styles copied from the web's `index.css`). |
| `assets/` | Icon, adaptive icon and splash images, generated from `../frontend/brand/*.svg` by `npm run assets`. |
| `plugins/withReleaseSigning.js` | Signs release builds with the SiteVerify key (see Signing). |
| `patches/` | A one-line fix to `expo-blur`, applied automatically on `npm install` (see Gotchas). |
| `android/` | **Generated** by `npx expo prebuild` from `app.config.ts`. Git-ignored; never edit by hand. |

Each screen file names the web screen it mirrors (e.g. `frontend/src/screens/admin/Users.tsx`).
When a web screen changes, change its native twin too.

## Running it (development)

Needs Node, the Android SDK and JDK 17 (on the home machine: `C:\Users\vijay\.jdks\jdk-17\...`),
and an emulator or a phone with USB debugging.

```bash
npm install
npx expo run:android
```

That builds and installs a **development build** (the SiteVerify Beta app with a dev menu) and
starts Metro, which serves the JavaScript and reloads it as you edit. Native changes (new native
packages, `app.config.ts`, `patches/`) need `npx expo run:android` again; JS changes don't.

To use the **local backend** instead of the live one (always do this when testing, so no test
data reaches production): start the backend, then
`EXPO_PUBLIC_API_BASE=http://10.0.2.2:5000 npx expo start` (10.0.2.2 is the PC as seen from the
Android emulator).

On Windows, run Gradle from PowerShell, not Git Bash (Git Bash breaks `gradlew.bat`).

Checks (run before committing): `npx tsc --noEmit` and `npx expo lint`.

## Building a release APK

1. `npx expo prebuild --platform android` (regenerates `android/` from `app.config.ts`; add
   `APP_VARIANT=production` for the production app).
2. **Copy the folder to a short path outside OneDrive** and build there. Inside OneDrive the C++
   step fails ("build.ninja still dirty after 100 tries": OneDrive touches the files mid-build).
   `native-app\scripts\build-release.ps1` does this copy itself. Never leave out every folder called
   `build` (`robocopy /XD build`): many packages keep the code they need in one.
3. Build there with the signing key supplied as Gradle properties. The simplest way is the script
   `native-app\scripts\build-release.ps1` (reads the alias and password from `PASSWORD.txt`
   without printing them; `-KeyDir` if the key folder is elsewhere). By hand, it does the
   following. On a PC with 7–8 GB RAM, limit the workers or it runs out of memory ("Insufficient
   system resources"). Close other heavy apps and the emulator first. Takes 3–20 minutes.

```powershell
$dir = "$env:USERPROFILE\SiteVerify-android-signing"
$env:ORG_GRADLE_PROJECT_SITEVERIFY_STORE_FILE = "$dir\siteverify-release.jks"
$env:ORG_GRADLE_PROJECT_SITEVERIFY_KEY_ALIAS = '<alias from PASSWORD.txt>'
$env:ORG_GRADLE_PROJECT_SITEVERIFY_STORE_PASSWORD = '<password from PASSWORD.txt>'
$env:ORG_GRADLE_PROJECT_SITEVERIFY_KEY_PASSWORD = '<password from PASSWORD.txt>'
# robocopy /MIR deletes android\local.properties (prebuild doesn't make one), so name the SDK here.
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
cd C:\sv\native-app\android
# The options are quoted: unquoted, PowerShell splits -Pkotlin.compiler... at the first dot.
.\gradlew.bat assembleRelease '-PreactNativeArchitectures=arm64-v8a' '--max-workers=2' '-Pkotlin.compiler.execution.strategy=in-process' '-Porg.gradle.parallel=false'
```

   **Phone APKs are built for `arm64-v8a` only** (every phone from roughly the last eight years):
   about half the size of an APK with all three chip types (94 MB). Add `armeabi-v7a` only if
   someone has a very old 32-bit phone; `x86_64` is only for the emulator and Chromebooks. The
   x86_64 emulator can't run an arm64-only APK: its ARM translation makes React Native mix x86
   and ARM libraries and crash (checked 2026-10-11: even the all-chips APK crashes when forced to
   ARM). Test on the emulator with the debug build or an APK that includes `x86_64`.

4. The APK is `android\app\build\outputs\apk\release\app-release.apk`. Copy it back as
   `native-app\SiteVerify-Beta-<version>.apk` (`*.apk` is git-ignored) and share it from there.
   Check the signature matches the current app with
   `apksigner verify --print-certs <apk>` (SHA-256 `b0811a73…ffea17c`).

Don't set `EXPO_PUBLIC_API_BASE` for a release build: it must use the live API.

| Version | Code | Variant | Notes |
|---|---|---|---|
| 2.0.0 | 100 | beta | First native build (2026-10-07), 94 MB, signed with the SiteVerify key |
| 2.1.0 | 101 | beta | Bill reading (OCR), items table, amounts, EDITED marks, History, date picker (2026-10-11). 50 MB, arm64 only (`SiteVerify-Beta-2.1.0-all-chips.apk`, 94 MB, has all three) |
| 2.2.0 | 102 | beta | Payment card: approve matched bills into the payment sheet; admin payment-sheet setup (2026-10-13). arm64 only |
| 2.3.0 | 103 | beta | Review screen in two tabs, Bill and Payment; a second tap on Approve is ignored (2026-10-13). arm64 only |
| 2.4.0 | 104 | beta | Screens retry by themselves after "Failed to fetch" (no signal, or the server restarting) (2026-10-17). arm64 only |
| 2.5.0 | 105 | beta | Bills in several pages (add, remove, read as one bill); back from a project after sending a bill from the Add bill tab returns to that tab (2026-10-29). arm64 only |
| 2.5.1 | 106 | beta | An expired login (after 7 days) goes to the login screen instead of every screen failing; bills waiting for signal are kept, not deleted, and send after logging in (2026-11-03). arm64 only |
| 2.5.2 | 107 | beta | Office: Payments tab (bills to pay in priority and due-date order, with Pending / Due soon / Past due / Completed) and a Paying card on the bill's Payment tab to set priority and due date (2026-11-04). arm64 only |
| 2.5.3 | 108 | beta | Light / dark / same-as-phone and five colour themes (Profile → Appearance); cleaner look; animated Welcome shown every time logged out (tap to skip); list and tab motion; crash recovery card (2026-11-05). arm64 only |
| 2.5.4 | 109 | beta | Supervisors see only projects the admin assigns (admin Users → Edit); supervisors request a new password from Profile instead of changing it; a new password logs out older logins; photos load through the API (2026-11-06). arm64 only |
| 2.5.5 | 110 | beta | Login: phone number in any format, remembered on the phone; a 15-minute wait after 5 wrong passwords; one "Try the demo" button opening a demo page (2026-11-06). arm64 only |
| 2.5.6 | 111 | beta | Admin: type the new password (or let one be made up) when resetting or answering a request; Users split into "Your team" and "Demo accounts" with a search bar; Overview tiles 2×2 on narrow phones (2026-11-06). arm64 only |
| 2.5.7 | 112 | beta | Admin Users: Show a supervisor's or accountant's current password; Remove user (logged out, can't log in, bills kept) and Restore (2026-11-06). arm64 only |
| 2.5.8 | 113 | beta | Typography: Inter font and one consistent type scale (titles, headings, cards, numbers, badges, nav) (2026-11-07). arm64 only |
| 2.5.9 | 114 | beta | Dark mode is neutral black instead of bluish navy (light mode and colour themes unchanged) (2026-11-09). arm64 only |
| 2.5.10 | 115 | beta | Fixes a crash when tapping a filter tab (My bills, Review, gallery); Home's number tiles open their list (2026-11-09). arm64 only |
| 2.6.0 | 116 | beta | Goods or service bill; payment priority (Urgent / This week / This month / Later) chosen when sending; sums check (Qty × Rate = Amount); History opens and closes; photos retry by themselves (2026-11-14). Needs the server from the same day. arm64 only |
| 2.7.0 | 117 | beta | Payment: bank details in separate boxes (filled from the vendor's last approval or from the bill photo), TDS rate picker (No TDS / 0.1% / 1% / 2% / 10%, worked out before GST); the bill type is read from the photo when sending (2026-12-11). Needs the server from the same day. arm64 only |
| 2.8.0 | 118 | beta | Bills can't be lost or sent twice: saved on the phone first and kept until the server confirms; unfinished bills kept (Continue / Delete); projects show with no signal (2026-12-22). Needs the server from the same day. arm64 only |
| 2.9.0 | 119 | beta | Bill scanner: finds and crops the page, stops blurry / dark / unreadable photos and asks for a retake; unclear bills marked for the office (2026-12-22). Needs the server from the same step. arm64 only |
| 2.10.0 | 120 | beta | Short bill form (photo, priority, Send); payment sheet fix; an outage shows as an outage; Matched / Payment sheet sections, bill numbers, four list views; crop corners find the bill's edges by themselves (2026-12-31, built from the branch `auto-page-edges`). arm64 only |
| 2.10.1 | 121 | beta | As 2.10.0, plus: a photo on the phone no longer stays black on the crop screen while thumbnails download on a weak signal (2026-12-31). arm64 only |
| 2.10.2 | 122 | beta | Offers new versions inside the app (Home card, Profile → About); crop corners stay on the bill when another printed sheet lies beside it (2026-12-31). **The last one to install by hand.** arm64 only |

## Signing

The same key as the browser-based app: `<your user folder>\SiteVerify-android-signing\`
(`siteverify-release.jks` + `PASSWORD.txt`), outside the repo. **Never commit it, and keep two
copies** (it can't be recovered; see [docs/HANDOVER.md](../docs/HANDOVER.md)). Without the
four properties above, a release build falls back to the debug key, which is fine on the emulator
but can't update an installed app.

## Updates: offered inside the app (since 2.10.2)

This app has its screens built in, so **any change to them needs a new APK** (with a higher
`versionCode`); backend changes reach it at once. Since 2.10.2 the app offers the new APK itself:

- It reads `https://vsitebill-app.onrender.com/app-update.json` (`frontend/public/app-update.json`) when
  it opens, and on coming back to it after 30 minutes. A newer `versionCode` for the same app id shows a
  card on Home and a row in Profile → About.
- On Wi-Fi the APK downloads by itself; on mobile data it waits for a tap. A download that breaks off
  carries on from there. It must match the published size and sha256.
- "Install" opens Android's own install screen. The first time, the phone asks to allow installs from
  SiteVerify. Android refuses an APK that isn't signed with the SiteVerify key. Bills on the phone stay.
- Code: `src/lib/appUpdate.ts`, `src/components/UpdateBanner.tsx`, `modules/app-updater` (Android).

**Publishing a version** (2.10.1 and older can't do this: those phones need 2.10.2 installed by hand once):

1. Build the APK (above), copy it to `native-app\SiteVerify-Beta-<version>.apk` and try it on a phone.
2. On GitHub: Releases → Draft a new release → tag `app-<version>` → attach the APK → Publish. The APK is
   served by GitHub, not by Render, so downloads don't load the server.
3. `powershell -ExecutionPolicy Bypass -File native-app\scripts\publish-update.ps1 -Apk native-app\SiteVerify-Beta-<version>.apk -Notes "What's new."`
   It checks the signature, the chip type and the upload, then writes `app-update.json`.
4. Commit and push `frontend/public/app-update.json` to `main`. Phones see it once the website is live.

If this repository is made private, phones can no longer download from its releases: keep the APKs in a
separate public repository (or other public place) and change the address in `publish-update.ps1`.

## Deliberate differences from the web app

Native equivalents, not changes in what the app does:

- **Native screens and transitions**: inner screens slide in; the Android back button steps back
  through screens and visited tabs, like the browser's back button.
- **Pull to refresh** on the list screens (there's no browser reload button), and screens refresh
  quietly when you come back to them.
- **Photo viewer**: pinch to zoom, double-tap to zoom, drag to pan.
- **Take a photo** opens the phone's own camera app; **Choose from gallery** opens the system photo
  picker. Photos are shrunk on the phone before upload, as on the web.
- **Dropdowns** (role, Shared Drive) open a native option sheet instead of Chrome's select dialog.
- **Bill date** opens the phone's own date picker (`@react-native-community/datetimepicker`, a
  native module: adding it needed a new build), like the web's date field does in Chrome.
- **Profile** shows the app version (e.g. `Version 2.1.0`) instead of the website's build date.
- **Saved offline**: after "Send to office" with no signal, the app shows "Saved on this phone"
  even though it can't load the project name; the website goes back to Home in that case.
- **Frosted glass** is blurred on Android 12 and later; older phones get the same tint without the
  blur.

## Known gaps (same on the website)

- **Offline, screens can't load data they haven't loaded yet.** The project list and project pages
  are fetched live, so with no signal the supervisor can only capture a bill from a project screen
  that was already open. Queued bills do save and send themselves when the signal returns (checked).
  Fixing this means keeping the last project list on the phone, in both apps.
- After the signal returns, Home keeps the "Failed to fetch" message until refreshed (pull down).

## iPhone

The same code builds an iPhone app (`ios.bundleIdentifier` is set). Building it needs a Mac with
Xcode, or EAS Build (Expo's cloud build), plus an Apple Developer account ($99/year) to install it
on phones or publish it. Not built or tested yet.

## Gotchas

- **Expo SDK 57 ships native modules precompiled.** A patch to a module's native source only
  takes effect if that module is listed under `expo.autolinking.android.buildFromSource` in
  `package.json` (done for `expo-blur`).
- **`expo-blur` noise patch** (`patches/expo-blur+57.0.3.patch`): the blur library overlays a grainy
  noise texture by default; the web's blur has none, so it's turned off. Re-check the patch when
  upgrading Expo.
- **Expo's `fetch`** replaces React Native's. It sends a photo only as a file part that can read
  its own bytes (see `billForm` in `src/lib/offlineQueue.ts`); the old `{ uri, name, type }` shape
  alone silently fails, and every upload would sit in the offline queue.
- **Changing the focus outline on a `TextInput`** itself makes Android drop its padding, so fields
  draw their frame and outline on a wrapper view.
- **A web `ring` next to `shadow-*` or `glass` never shows** (Tailwind draws both with
  `box-shadow`, and the shadow wins), so the native app leaves those rings out too, on purpose.
- **Dev builds only:** after using the camera, the dev build often shows "Cannot connect to Expo
  CLI"; dismiss it. Release builds don't connect to Metro.
