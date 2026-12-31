# SiteVerify — instructions for Claude

SiteVerify (repo: `vijayyh/VsiteBill-App`) is a mobile-first web app for KH Group / Sustaniq
construction sites: site supervisors photograph delivery bills (challans), the office/accountant
checks each bill against its purchase order and marks it Matched or Flagged, and an admin manages
users, projects and the Google Drive archive. Full overview: [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md).

This project is worked on from **two machines** (office and home). Your memory does not carry
between them — this file and `docs/PROGRESS.md` are the shared memory. Treat them that way.

## Every session

**On a new machine:** read [docs/HANDOVER.md](docs/HANDOVER.md) first (where every service and
secret lives, the signing key, and the owner's working notes), then README → "Setting up a new
machine".

**At the start:**
1. Run `git pull` before touching anything.
2. Read the "Where we left off" section of [docs/PROGRESS.md](docs/PROGRESS.md) and tell the user,
   in a few lines, where things stand and what the next step is.

**Before the session ends, or whenever the user says they're stopping:**
1. Add a dated entry to the top of the "Session log" in `docs/PROGRESS.md` (what changed, what was
   verified, anything left half-done), and rewrite "Where we left off".
2. Commit and push, so the other machine can pick up from exactly here.

## How the user wants to work

- **Live preview, never a silent build.** Start the dev servers (`.claude/launch.json`:
  `siteverify-backend` on :5000, `siteverify-frontend` on :5173) and build screen by screen,
  checking each change in the browser preview. Only produce a final build artifact (e.g. an APK)
  when explicitly asked.
- **One roadmap step at a time.** For the production-readiness roadmap in `docs/PROGRESS.md`:
  finish one step, verify it working, then stop for the user's feedback before starting the next.
- **No fabricated data.** Seed only real demo login accounts and the minimum structural data (the
  starter project list). Never seed fake vendors, bills or other activity. If you create test
  records to verify something, delete them afterwards (database rows *and* stored photos).
- **Offline-first for anything a supervisor submits.** Sites often have no signal: capture must
  work with zero connectivity, queue on the device (IndexedDB), and auto-send on reconnect, with a
  clear difference between "waiting for signal" and "sent to office".
- **Native device features over custom UI.** e.g. "Take a photo" opens the phone's own camera
  (`<input type="file" capture="environment">`), not an in-browser camera screen.
- **Git commits:** never add a `Co-Authored-By: Claude …` trailer — the user wants only themselves
  shown as the author on GitHub. Only commit/push when the user asks (or at session end, per above).
- Wording in the UI says **"bill"** (not delivery/challan) for the thing a supervisor uploads.

## Worker protocol: Claude = headmaster, Antigravity = worker (set up 2026-12-05)

**Opt-in only.** By default Claude works on its own, as always. Use this workflow only when the
user asks for it ("use the worker", "use Antigravity", …), for that task or that session. Never if
`agy` isn't installed on this machine (install steps: `docs/HANDOVER.md` → 3a); then just carry on
alone without mentioning it.

When asked, heavy execution goes to the Antigravity CLI `agy` (Gemini 4 Hydrogen, the
user's Google quota). Claude plans, designs, writes the brief, verifies and decides; the worker
codes, runs the checks and fixes its own failures in a loop before it reports. **Quality is still
Claude's job**: the worker's "done" is a first filter, never proof.

- **Delegate** when the job needs many edits or a run-fix-run loop: a feature across several files,
  writing tests, porting a web change to its native twin, chasing lint/type/test failures, a
  mechanical refactor. **Do it yourself** when it's small (one or two edits, under ~5 min), needs the
  user's product judgment, or is high-risk (login/passwords/tokens, permissions in `access.py`,
  payment sheet, concurrency, migrations, deploys, anything live or secret), and always for git,
  docs (`PROGRESS.md`, `CLAUDE.md`) and the browser-preview check. Unsure → do it yourself.
- **Brief:** copy `worker/brief_template.md` to `worker/tasks/NN_name.md` (NN = next number). One
  focused task per brief. Fill in the **Design** section with the decisions (endpoint, data shape,
  where the code goes, helpers to reuse, exact UI wording, what must not change): that is where
  Claude's quality goes in. The worker's own rules (hard limits, work loop, checks, report) are in
  `AGENTS.md`, which agy loads automatically; don't repeat them in the brief.
- **Run** with the Bash tool, `run_in_background: true` (you're told when it ends):
  `powershell -ExecutionPolicy Bypass -File worker/delegate.ps1 worker/tasks/NN_name.md`
  Options: `-Level low|medium|high` (Hydrogen effort; default `medium`; `low` for mechanical work,
  `high` for hard debugging), `-Continue` for a fix round in the same worker conversation,
  `-TimeoutMinutes N` (default 40). The first time in a session, open a Terminal tab running
  `powershell -ExecutionPolicy Bypass -File worker/watch.ps1` so the user can watch the worker live.
  Don't edit files the worker is working on while it runs.
- **Verify** (cheapest first): the delegate output ends with the worker's summary, so read that, not
  the raw logs (`worker/reports/NN.live.txt` / `.log` only if something failed or was denied). Then
  `git diff --stat`, then read the diff of the source files (skip generated files) against the brief
  and CLAUDE.md, run the checks yourself (pytest / lint / build / tsc), and check UI in the browser
  preview (light + dark, phone + desktop). Restart `siteverify-backend` first if backend code changed.
- **Fix:** a one- or two-line problem → fix it yourself. Bigger → `worker/tasks/NN_name_fixK.md`
  (what's wrong, where, what's expected) and re-run with `-Continue`. At most 3 fix rounds, then do it
  yourself or ask the user.
- **Log** each task in `worker/LOG.md` (date, task, level, rounds, worker time, result). Commit
  `worker/tasks/`, the `_summary.md` reports and `LOG.md`; the raw logs are git-ignored.
- **If `agy` isn't installed** or its quota is used up (`agy usage`), work alone. The worker's permissions live in `C:\Users\vijay\.gemini\antigravity-cli\settings.json`
  (allow/deny rules per project folder; never `--dangerously-skip-permissions`). If a command the
  worker needs is denied, ask the user before adding a narrow allow rule.

## Tests

Backend tests live in `backend/tests/` (pytest). Run `.venv/Scripts/python -m pytest` from
`backend/` after any backend change and before committing; add a test for each new endpoint or
bug fix. Tests build their own temporary database via the migrations, through
`create_app(test_config)` in `conftest.py`, and blank the S3/Google settings, so they never touch
real storage.

CI (`.github/workflows/ci.yml`) runs the backend tests plus the frontend `npm run lint` and
`npm run build` on every push, and Render only deploys after it passes. Run the same commands
locally before pushing. A red CI run means the live site did **not** update.

## Native app (`native-app/`)

A React Native + Expo version of the app (same screens, same API), in `main` since 2026-10-07;
see [native-app/README.md](native-app/README.md). While it exists, **a change
to a web screen needs the same change in its native twin** (each native screen names the web file
it mirrors). Verify it on the Android emulator against the local backend, never the live one.
Run `npx tsc --noEmit` and `npx expo lint` in `native-app/` before committing. Release APKs:
`native-app/scripts/build-release.ps1` (needs the signing key folder, never in git; see HANDOVER). `native-app/android/`
is generated (`npx expo prebuild`) and git-ignored; release signing comes from Gradle properties
(see the README), never from files in the repo.

## Gotchas that have bitten before

- **Work on `main`.** Merge any feature branch into `main` before the session ends.
- **Checking the live site:** use the login page's "Try the demo" button → Site Supervisor or Office /
  Accountant (`/demo`). Claude must not type passwords into the live site; for the admin view, the user
  logs in themselves in the browser pane.
- **Render auto-deploy** after CI passes did not fire once (2026-10-10). After pushing to `main`,
  check the live site has the change (e.g. grep the website's JS bundle for new text); if not, the
  user deploys by hand in the Render dashboard.
- **Google Sheets goes through plain requests** (`payment_sheet._call`), never `build("sheets", …)`: that client takes
  ~50 MB and 0.5 s CPU each time, and took the live site down (2026-12-30). Render has 512 MB for everything:
  measure memory before adding a heavy library to a request.
- **An outage must never look like an empty list:** `useApiGet` stays `loading` while the server can't be reached;
  show "No bills yet" and numbers only once `data` is there (`–` before that).
- **Payment sheet:** never connect the live register from a local machine; test with a copy (see
  README). Row locks only behave for real on Postgres (SQLite ignores them), so concurrency changes
  are checked on a throwaway Postgres as well as with pytest.

- **Backend auto-reload is off** (`use_reloader=False` in `backend/app.py`, because Werkzeug left
  orphaned duplicate processes on Windows). Restart the `siteverify-backend` preview after every
  backend code change.
- **Database schema changes go through Flask-Migrate**, never `db.create_all()`:
  `flask db migrate -m "…"` then `flask db upgrade`, run from `backend/` using the venv's `flask`
  (it finds `app.py` on its own). Commit the generated file in `backend/migrations/versions/`.
  Production runs `flask db upgrade` automatically as part of its start command.
- **Render is not Blueprint-synced.** Editing `render.yaml` does *not* change the live services.
  Env vars and the start command must be changed in the Render dashboard; keep `render.yaml` in
  step as documentation.
- **Secrets never go in git.** `backend/.env` is gitignored; `backend/.env.example` lists the keys.
  The live values are in the Render dashboard (vsitebill-api → Environment).
- **Photo storage:** `backend/siteverify/storage.py` uses the S3-compatible bucket when the `S3_*`
  env vars are set, and falls back to local disk (`backend/uploads/`) when they aren't.
  `/uploads/<key>` streams the photo through the API — never redirect to the bucket's URL: some
  networks can't resolve `*.supabase.co`, and photos went blank there.
- **Supervisors see only their assigned projects** (`backend/siteverify/access.py`); office and
  admin see all. New project-scoped supervisor endpoints must check `can_use_project`.
- **Logins and passwords** (login security, 2026-11-06):
  - Look users up with `phones.find_user` (any phone format, last 10 digits; skips removed users),
    never `User.query.filter_by(phone=…)`. Lists of users to alert or count use `User.active()`.
  - A new password goes through `user.replace_password` (bumps `token_version`, which logs out
    every older login). Supervisors can't change their own; they request one.
  - `throttle.py`: 5 wrong passwords → 15-minute wait (`login_locks`); the two demo-button numbers
    are exempt. Tests that need wrong logins use the admin number or a new user.
  - **Readable password copies exist on purpose** (the owner asked, trade-offs explained):
    `password_copy.py` encrypts with a key from `JWT_SECRET`; rotating `JWT_SECRET` makes them
    unreadable until each person's next login. Never keep or show admins' passwords.
  - Removing a user is soft (`removed_at`): login refused, bills kept, Restore undoes it.
  - On Render the server refuses to start without a real `JWT_SECRET`.
- **Testing as admin locally:** the local admin's password isn't known. Make a temporary admin
  (or mint a token with `issue_token`) and delete it afterwards. SQLite reuses deleted ids, so a
  saved login on the emulator can end up pointing at a different user: log in again if admin
  screens suddenly answer 403.
- **Production server settings** live in `backend/gunicorn.conf.py` (gthread, 4 threads since 2026-12-05 to stay under Render's 512 MB, 120 s
  timeout), which gunicorn loads automatically. Gunicorn doesn't run on Windows; CI smoke-tests it.
- **Phone app updates come from `frontend/public/app-update.json`** (since 2.10.2): phones install whatever it names,
  so change it only with `native-app/scripts/publish-update.ps1`, after the APK is on GitHub Releases and tried on a
  phone. Making the repo private breaks the download (see `native-app/README.md` → Updates).
- **Own Android modules:** a plain `AsyncFunction` runs on one queue shared by the whole app. Anything slow (network, big
  files) goes in `AsyncFunction(…) Coroutine { withContext(Dispatchers.IO) { … } }`, or it holds up saving and cropping.
- **Checking a release APK's text:** the bundle is Hermes bytecode; strings with non-ASCII characters
  (’ …) are stored as UTF-16, so search for them in UTF-16 or pick plain-ASCII strings.
- **Drive archive = one PDF per bill** (2026-11-07): "Save to Drive" sends all of a bill's pages,
  in order, as one PDF (`bill_pdf.py`; JPEGs embedded unchanged, Pillow only for other formats or
  EXIF-rotated photos; separate images only as a fallback). `POST /api/admin/drive/convert-to-pdf`
  converts bills saved earlier as page images (batches; old images go to Drive's trash).
- **Photos are shrunk in the browser before upload** (`frontend/src/lib/compressImage.ts`), and
  gallery thumbnails lazy-load (`AuthImage`). Keep both when touching the upload or gallery code.
- **Service worker / offline / update banner can only be tested on a real build.** Use the
  `siteverify-frontend-build` preview (`vite preview` on :4173, run `npm run build` first), not the
  dev server. `UpdateBanner` relies on the existing `autoUpdate` behaviour (skipWaiting +
  clientsClaim); changing `registerType` would break it.
- **Render free plan sleeps after 15 min idle.** A slow first request after a quiet spell is that,
  not a bug. Measure before assuming otherwise. The opening splash pings `/api/health` to start
  the wake-up early (`src/lib/splash.ts`).
- **Opening splash and icons.** The splash is plain HTML/CSS in `frontend/index.html` (so it paints
  before the app loads), played by `src/lib/splash.ts`, once per session. Its first frame must
  stay identical to the Android native splash (`pwa-512.png` drawn at 300 px on navy `#1A3C5E`).
  So if the logo changes, update `frontend/brand/*.svg` **and** the inline SVG in `index.html`,
  run `npm run icons`, push, then rebuild the APK (`bubblewrap update` fetches the icons from the
  live site). It can't block offline use: it never waits more than 5 s, and skips the wait offline.
- **Timestamps** are stored as naive UTC; always serialize with `iso_utc()` from `models.py` or
  the browser shows them 5h30m off.
- The `.claude/launch.json` backend path is the Windows venv (`backend/.venv/Scripts/python.exe`).
  On macOS/Linux it is `backend/.venv/bin/python`.
- **After any server change, test a real login on the live site** ("Try the demo"), not just
  `/api/health`. On 2026-11-05 logins were down ~45 min while health checks still answered.
- **Never start threads (or open network connections) in gunicorn's master process** (`when_ready`,
  module level of `gunicorn.conf.py`). A worker forked mid-HTTPS-call inherits a held OpenSSL lock
  and hangs on the next password check. Background work goes in `post_worker_init`.
- **Keep-alive:** `backend/siteverify/keepalive.py` pings the API's own `/api/keepalive` every
  10 min on Render (only where `RENDER_EXTERNAL_URL` is set; off with `KEEPALIVE=off`). It keeps
  Render (15-min sleep) and Supabase awake. It uses ≤ 744 of Render's **750 free hours per
  workspace**: no other free web service may run in this Render workspace. The user wants to stay
  on free plans.
- **Themes (light/dark + 5 colours) — colours are tokens, never hard-coded.**
  - Web: tokens in `frontend/src/index.css` (`:root[data-theme="dark"]`, `:root[data-accent="…"]`),
    set by `src/lib/theme.ts` and before first paint by a script in `index.html`. Use `accent` for
    fills with white text, `accent-ink` for links and icons on the page, `card` / `edge` / `line`
    / `solid` instead of white/black, `brand` for big brand surfaces (Welcome). `dark:` variants
    exist for the few Tailwind palette colours.
  - Native: `native-app/src/lib/theme.ts` builds `colors` once at start from the saved choice;
    `lib/appearance.ts` saves and reloads the app. Use `colors.*`, `surface()`, `edge()`, `line()`,
    `accentShade()`; never `'rgba(255,255,255,…)'` for surfaces.
  - **Check every new or changed screen in light and dark**, and white text only on `accent` fills.
  - The opening splash stays navy whatever the theme (it must match the Android native splash).
  - Dark is **neutral black** (2026-11-09: `#0a0a0b` page, `#161618` cards), never bluish navy.
- **Desktop view (2026-11-09, website only):** `lib/layout.ts` (Automatic → desktop for office/admin
  on ≥ 1024 px; never below 768 px or logged out). Desktop-only styling uses the `desk:` variant
  (`<html data-layout="desktop">`), so Phone view stays exactly as it was: never change a phone class
  for desktop, add a `desk:` one. In 2-column grids, wide items (notices, empty states, loading)
  get `desk:col-span-2`. Check new screens in both views. The phone app has no Desktop view.
- **Bill type and payment priority (2026-11-14):** a bill is `goods` or `service`
  (`deliveries.bill_type`; service rows also have `workers`). The supervisor picks the payment
  priority when sending; it's stored as critical/high/medium/low but shown as Urgent / This week /
  This month / Later, and it sets `due_date` (`bills.due_date_for`). Sending stays lenient: an
  unknown type or priority is dropped, never refused.
- **Sending bills (2026-12-22):** every bill has its own id (`clientId` → `deliveries.client_id`,
  unique), and the server stores each id once. The apps save a bill on the device first and remove it
  **only** when the server's answer has a `delivery`. Never add a path that drops a queued bill on an
  error. Unfinished forms are kept in `lib/drafts.ts`; a new form field must be added to `BillFields`
  there (both apps), or it's lost when the form is reopened.
- **Short form and reading on arrival (2026-12-30):** the supervisor only has to pick the payment priority;
  the details are optional, under "Bill details". A bill whose pages weren't all read on the device is sent
  with `readOnArrival=1`: the server stores it at once (`deliveries.reading_state` = waiting → done / failed)
  and `readings.py` reads it in a background thread (4 tries, 5 min apart, queued in `waiting_readings`, so a
  restart loses nothing; restarted by the next bill, the office opening it, or the keep-alive ping).
  It fills **only empty fields**, never what someone typed, and an office save cancels it. Older apps don't send
  `readOnArrival` and work as before. The review form refills only while untouched: keep it so, or
  its refreshes wipe what the office is typing. Tests call `readings.read_waiting()` themselves (`kick` does nothing in tests).
- **Photo crop and check (2026-12-22):** the website's `lib/findPage.ts`, `lib/photoCheck.ts` and
  `checkPage` in `lib/cropPhoto.ts` have exact Kotlin copies in `native-app/modules/bill-scanner`
  (`PageFinder.kt`, `PhotoCheck.kt`). Change both together, limits included. In `findPage`, cutting part of a bill is worse
  than keeping some table: measure a change on many photos (how often is part of the page lost?), not on one. A photo that fails is stopped, but
  after 3 in a row it can be used anyway (`photo_unclear`): keep that way out, a faded bill must reach the office.
- **Photo outages:** if the bucket fails, `/uploads/<key>` answers 503 and the apps retry. Check
  the bucket itself (a GetObject from the local backend) before suspecting the app.
- **Photos on the phone itself** (native): show them with `components/LocalPhoto.tsx`, never expo-image. expo-image shares
  a few threads with the thumbnails being downloaded, and on a weak signal the photo stayed black.
- **Native gradients:** never switch `experimental_backgroundImage` on and off on an existing view
  (e.g. `active ? gradient : undefined`): Android crashes (`IllegalArgumentException` in
  `LinearGradient`, RN 0.86). Put the gradient on its own child layer that is mounted/unmounted.
- **Sideways strips** (project cards, filter tabs, thumbnails) take `ref={useSideScroll()}` so a PC
  mouse wheel/drag can move them; touch is left to the browser.
- **Typography (2026-11-07):** font is **Inter** everywhere (web `@fontsource/inter` in index.css and
  the splash in index.html; native `@expo-google-fonts/inter`, `fonts` in `lib/theme.ts`). One scale:
  page titles 30/700/1.2 (`PageTitle`), section headings 18–19/600/1.25 (normal case, not small
  caps), card titles 16–18/600, body 15, labels 13–14, secondary ≥ 12, badges 13/600, bottom nav 12,
  big numbers 24–30/700 with tabular digits. **700 only for page titles and big numbers**; other
  emphasis is 600. Counter bubbles keep their small size. Narrow card values (PO no.) must still
  fit: web uses a smaller size, native `adjustsFontSizeToFit`.
- **Motion:** respect "reduce motion" (web: the global `prefers-reduced-motion` rule in index.css;
  native: Reanimated follows it). Screen fades are opacity-only, because moving a screen drags its
  fixed bottom bar. New list containers: add `stagger` (web) / `ItemIn` (native).
- **Crash safety:** each web screen is wrapped in `CrashGuard` (App.tsx `ScreenFade`); native uses
  `components/CrashCard.tsx` as Expo Router's `ErrorBoundary`. Don't remove them.
- **Welcome** shows every time the app opens logged out (tap the picture to skip); logged-in users
  skip it. There is no "seen once" flag any more.
- **Payments:** "Paid" comes from the payment sheet's Status column (read at most once a minute);
  the app never writes Status or Pay Receipts. Testing on the real sheet needs the user's OK and
  must be undone afterwards.
