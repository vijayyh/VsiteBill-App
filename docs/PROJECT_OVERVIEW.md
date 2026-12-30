# SiteVerify — Project overview

A one-file summary of the whole project: what it does, who uses it, how it's built, and where
things live. For the step-by-step history see [PROGRESS.md](PROGRESS.md). For the in-depth "why
every choice was made" write-up, see the technical guide:
https://claude.ai/code/artifact/b63f0fa5-c550-4459-85e0-6646b4a24850

---

## What it does

On KH Group / Sustaniq construction sites, every material delivery (cement, steel, …) arrives
with a paper bill (delivery challan). Those bills have to be checked against the purchase order
(PO), so shortfalls and over-deliveries get caught before the vendor is paid.

SiteVerify replaces the paper chase:

1. The **site supervisor** photographs the bill on their phone (one or more pages), picks the
   **payment priority** (Urgent, This week, This month or Later) and sends it. That is all they have
   to do. When there's signal the app reads the photo (OCR) and shows what it found: vendor, bill no.
   and date, PO no., whether it's a **goods bill** (materials delivered) or a **service bill**
   (labour, hire, repairs), every row on the bill (goods: description, quantity, unit, rate, amount;
   services: also the number of workers, with days or hours as the quantity) and the amounts
   (taxable, CGST/SGST/IGST, total). Under "Bill details" the supervisor can check, correct or type
   these, with sums checks on the rows, but doesn't have to. It works with no signal: the bill waits
   on the phone, sends itself once back online, and is **read when it arrives** at the server.
2. The **office / accountant** sees every bill per project, compares delivered vs ordered quantity,
   and marks it **Matched** or **Flagged** for follow-up, with a note. They can correct anything,
   including the bill type and priority; every change is kept in the bill's **History** (who, when,
   from → to). On a PC the website switches to a **Desktop view**: a sidebar (which shrinks to
   icons), the screens across the whole width, and on the review screen the bill photo shown big
   beside the details, with page arrows, thumbnails and zoom.
3. The accountant can save any bill to a company **Google Drive** archive, sorted into one folder
   per project and numbered in sequence, one PDF per bill with all its pages
   (`KH-PRJ-014-001-UltraTech-2026-10-02.pdf`).
4. A matched bill is **approved for payment**: it becomes a row in the **payment sheet** (a Google
   Sheet, the payment register) with its Pay ID, site, category, payee, bank details, amounts held
   back (on hold, advance, TDS), the payable amount and a link to the bill photo. The payment
   manager works from the sheet: rows are coloured by Status (yellow = new, brown = Pending, orange
   = On hold, green = Paid with the receipt attached, grey = Rejected) and they set Paid and attach
   the payment slip there. The app never writes Status or Pay Receipts.
   The office's **Payments** queue (Review → Payments) lists the approved bills in paying order:
   priority (Urgent / This week / This month / Later / Unassigned: chosen by the supervisor,
   changeable by the office) then the earliest due date (set by the priority: Urgent that day,
   This week its Sunday, This month its last day; Later or none the bill date + 30 days), in
   Pending / Due soon (≤ 7 days) /
   Past due / Completed tabs. A bill is **Completed** when its Status in the sheet is Paid (read
   back at most once a minute), with the Pay Receipts value as its reference. If the sheet has
   Priority / Due Date / Days Left / Urgency headings, the app fills them in.
5. The **admin** manages user accounts, projects, password resets, the Drive connection and the
   payment sheet, and can see every bill across all projects.

Every user can pick the look in **Profile → Appearance**: Theme (Light / Dark / Same as phone) and
Colour (Navy, Petrol, Evergreen, Graphite, Terracotta), saved on the device. The app opens on an
animated Welcome screen whenever nobody is logged in (tap the picture to skip to the login page).

## Users and roles

| Role | Can do |
|---|---|
| Site supervisor | Sees only the projects an admin assigned them. Pick a project → take/choose a photo → pick the payment priority → send (offline-capable; checking or typing the bill details is optional). Sees all of their own bills (never other supervisors'), and gets an alert when one is flagged or matched. Can't edit or review bills, and can't change their own password (Profile → "Request a new password" asks the admin). |
| Office / accountant | Dashboard with Pending / Flagged / Matched-this-month counts. Per-project gallery (All / Pending / Flagged / Matched). Review a bill (two tabs: Bill and Payment), edit details, flag or match it, save it to Drive, approve a matched bill for payment on the Payment tab (it becomes a row in the payment sheet), set its payment priority and due date, work through the Payments queue (Review → Payments), and see its history (what the supervisor changed from the photo reading, and every later edit). Open the Drive archive and each project's folder, view-only. |
| Admin | Overview stats; Users: create users (supervisors with their projects), search by name or phone, see demo accounts apart, set a new password (typed or made up) or answer a password request, see a supervisor's or accountant's current password, remove a user (and restore them); create projects and edit their name/colour, connect Google Drive (and pick a Shared Drive) and the payment sheet, view all bills and open any of them (same review screen as the office, with its history). |

Login is by phone number (any format: matched on the last 10 digits) + password; the device
remembers the last number typed. 5 wrong passwords for one number → a 15-minute wait. There's no SMS
or email: "Forgot password" (or a supervisor's "Request a new password") files a request that an
admin answers by setting a password and sending it on WhatsApp. Any new password logs out every
older login of that user. The login screen's "Try the demo" opens a page with two shared demo logins
(Site Supervisor, Office / Accountant).

Passwords are checked against a one-way hash. On the owner's request, supervisors' and accountants'
passwords are also kept as an encrypted copy (key derived from `JWT_SECRET`) so an admin can read
them; admins' passwords never are. A removed user can't log in but their bills and history stay.

## Bill lifecycle

```
Supervisor sends bill ──► PENDING ──► accountant reviews ──┬──► MATCHED  (quantities agree)
                                                           └──► FLAGGED  (API status "REVIEW":
                                                                          mismatch / follow-up)
MATCHED or FLAGGED bills can be re-opened and changed at any time.
Any bill can be saved to Google Drive; bills are never deleted by the app.
A MATCHED bill can be approved for payment once: a row in the payment sheet (later changes to
the bill don't change that row).
```

## Architecture

```
 Phone / browser (PWA)                     Render                         External
┌──────────────────────┐   HTTPS/JSON   ┌───────────────────┐
│ React app            │ ─────────────► │ vsitebill-api     │ ──► Postgres (Supabase)
│ (static files on     │   JWT bearer   │ Flask + gunicorn  │ ──► Supabase Storage
│  vsitebill-app)      │                │                   │       (bill photos, S3 API)
│ IndexedDB upload     │ ◄── photo ──── │ /uploads/<file>   │ ──► Google Drive API
│ queue + service      │  bytes, after  │  streams it from  │       (bill archive)
│ worker (offline)     │  login check   │  storage          │
└──────────────────────┘                └───────────────────┘
```

- The **frontend** is a single-page app compiled to static files (no server process in production).
- The **backend** is a stateless JSON API: auth is a signed JWT, not a server session, so any number
  of instances could run.
- **Photos** are never served through public links: `/uploads/<file>` checks login, then streams
  the photo from storage itself (it used to redirect to Supabase, but some networks can't reach
  Supabase's domain), with a 1-week private cache.

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router 7 |
| Offline | `vite-plugin-pwa` (service worker caches the app shell), `idb` (IndexedDB upload queue) |
| Backend | Python 3.14, Flask 3, Flask-SQLAlchemy, Flask-Migrate (Alembic), PyJWT, gunicorn |
| Database | SQLite for local development, PostgreSQL in production |
| Photo storage | Supabase Storage via its S3-compatible API (boto3); local disk fallback in dev |
| Archive | Google Drive API v3 (OAuth2 + PKCE, one admin-connected account) |
| Hosting | Render: static site + web service + managed Postgres |
| Native app (beta) | React Native 0.86 + Expo SDK 57, TypeScript, Expo Router; SQLite upload queue; `native-app/` |

## Data model (`backend/siteverify/models.py`)

| Table | Holds |
|---|---|
| `users` | name, initials, phone (login), password hash, role (`supervisor`/`accountant`/`admin`), token version (a new password ends older logins), encrypted password copy (supervisors/accountants), removed-at |
| `project_assignments` | which projects each supervisor may see and send bills to |
| `login_locks` | wrong-password count per phone number and the 15-minute wait after 5 |
| `projects` | id (`kh-014`), code (`KH-PRJ-014`), name, colour; Drive folder id + next bill number |
| `deliveries` | one bill: project, uploader, type (`goods` or `service`), vendor, bill no. and date, PO no., taxable amount, CGST/SGST/IGST, total, ordered qty, note, status, photo filename, upload time, Drive file id/link/sync time, payment priority (chosen by the supervisor when sending; stored as critical/high/medium/low, shown as Urgent / This week / This month / Later) and the due date it gives (Urgent: that day; This week: its Sunday; This month: its last day; Later or none: bill date + 30 days). `item` and `delivered` are a summary of its items (names joined, quantities added up) |
| `delivery_items` | the rows of a bill, one per line of its table (one for a single-item bill): description, quantity (on a service bill: days or hours), unit, rate, amount, and on a service bill the number of workers, in printed order |
| `bill_changes` | each save of a bill, only ever added to: who, when, and each value from → to ("sent": what the supervisor changed from the photo reading; "read": the photo read after the bill arrived; "edited": an office/admin save, including status and note) |
| `waiting_readings` | bills that arrived unread (sent without signal) and still have to be read at the server: tries so far and when the next one is due |
| `ocr_scans` | each reading of a bill photo (all the text found, plus everything read off it and how sure it was), linked to the bill it became once sent, so OCR output can be compared with what the office confirmed |
| `password_reset_requests` | "forgot password" requests and who resolved them |
| `google_drive_account` | the single connected Google account (refresh token, the permissions it granted, root folder, chosen Shared Drive) |
| `payment_sheet` | the connected payment sheet: spreadsheet id, tab, the heading row and where each column is, the next Pay ID number |
| `payment_approvals` | a bill approved for payment (one per bill): Pay ID, category, bank details, bill amount, on hold / advance / TDS, its sheet row, who approved it and when; and what the sheet says: its Status, when the app first saw it Paid, and the receipt/UTR as the payment reference |
| `vendor_bank_details` | each vendor's bank details as last entered, to fill in the next approval |
| `drive_oauth_state` | short-lived PKCE verifier between "Connect Drive" and Google's callback |

Schema changes go through Flask-Migrate (`backend/migrations/`); see the README.

## API (`backend/siteverify/routes/`)

| Prefix | Endpoints |
|---|---|
| `/api/auth` | `POST /login`, `GET /me`, `POST /change-password` (not supervisors), `POST /forgot-password`, `POST /request-password` (logged in) |
| `/api/projects` | list (with pending/flagged/matched counts), get one, list a project's bills |
| `/api` | `GET /deliveries` (across projects; supervisors get only their own), `POST /projects/<id>/deliveries` (upload), `GET /deliveries/<id>` (supervisors: own only), `PATCH /deliveries/<id>` (also payment priority and due date), `GET /deliveries/<id>/changes` (the bill's history) and `POST /deliveries/<id>/save-to-drive` (accountant + admin) |
| `/api/notifications` | list, unread count, mark one / all read |
| `/api/ocr` | `GET /status` (is bill reading set up), `POST /bill` (read a bill photo: vendor, bill no. and date, PO number, the items table and the amounts, each with a confidence) |
| `/api/payment-sheet` | `GET` (is it set up, where is it, the categories; accountant + admin), `POST` (connect by link: checks the headings, sets up colours and the Status dropdown; admin), `DELETE` (admin) |
| `/api/deliveries/<id>/payment` | `GET` (the vendor's remembered bank details), `POST` (approve a matched bill for payment: adds its sheet row; accountant + admin) |
| `/api/payments` | `GET` the payment queue in paying order, with paid status read back from the sheet (`?refresh=1` forces a read; accountant + admin) |
| `/api/office` | `GET /stats` (pending, flagged, matched this month), `GET /drive` (read-only Drive links; accountant + admin) |
| `/api/admin` | overview, all bills, users (create, projects, reset password, view password, remove `DELETE`, restore), password-reset requests, projects (create, edit), Drive (status, connect, callback, disconnect, shared drives) |
| `/uploads/<file>` | login-protected photo access (streams the photo from storage; 503 when the bucket is failing, and the apps retry) |
| `/api/health` | uptime check used by Render and the opening splash |
| `/api/keepalive` | runs `SELECT 1`; called every 10 min by the API itself (`siteverify/keepalive.py`) so the free Render service and Supabase don't sleep |

## Deployment

| Piece | Where |
|---|---|
| Frontend | Render static site `vsitebill-app` → https://vsitebill-app.onrender.com |
| Backend | Render web service `vsitebill-api` → https://vsitebill-api.onrender.com. Start command: `flask db upgrade && gunicorn app:app` |
| Database | Supabase Postgres, project `VsiteBilll-DB` (Singapore, free plan), through the session pooler, since 2026-10-16. Free projects pause after about a week with no use. (Before: Render Postgres `vsitebill-db`, free tier, expired 2026-10-19.) |
| Photos | Supabase project → Storage bucket `siteverify-bills` |
| Google OAuth client | Google Cloud Console (Workspace domain `sustaniq.in`, consent screen "Internal") |

Both Render services auto-deploy on every push to `main` once CI passes. The API stays awake
through its own keep-alive, which uses up to 744 of the workspace's 750 free instance hours a
month, so no other free web service can share this Render workspace. The Render services are **not**
Blueprint-synced: `render.yaml` documents the setup, but env vars and commands are changed in the
Render dashboard.

### Backend environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection: the Supabase session pooler URL, set by hand on Render. Unset locally, which means SQLite |
| `FLASK_APP` | `app.py`, so `flask db upgrade` can find the app |
| `JWT_SECRET` | signs login tokens |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google sign-in for Drive and the payment sheet (the OAuth client also needs the Google Sheets API enabled in its Cloud project) |
| `FRONTEND_URL` | where the Drive OAuth flow sends the admin back to |
| `S3_ENDPOINT_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET`, `S3_REGION` | photo storage. Unset locally, which means local disk |
| `GOOGLE_VISION_API_KEY` | reading bill photos (OCR) with Google Cloud Vision. Unset means the bill form isn't filled in automatically |
| `RENDER_EXTERNAL_URL` | set by Render itself; where it's set, the keep-alive pings it every 10 min |
| `KEEPALIVE`, `KEEPALIVE_MINUTES` | optional: `KEEPALIVE=off` stops the keep-alive; the interval defaults to 10 |

The frontend's only setting is `VITE_API_BASE`, the backend URL; locally it defaults to `:5000`.

## Repository map

```
backend/
  app.py                    entry point (dev server: python app.py)
  requirements.txt
  migrations/               Flask-Migrate / Alembic schema history
  siteverify/
    __init__.py             create_app(): config, blueprints, /uploads route, seeding
    config.py               all settings, read from env vars / backend/.env
    models.py               database tables
    auth.py                 JWT issue/verify, login_required / require_role
    access.py               which projects a supervisor may use
    phones.py               phone numbers in any format → the account
    throttle.py             the wait after too many wrong passwords
    password_copy.py        the encrypted readable copy of passwords for the admin
    storage.py              photo storage (Supabase S3 or local disk)
    drive.py                Google Drive OAuth + uploads
    ocr.py                  reading bill photos (OCR): Google Vision provider + the bill parser
    readings.py             reads bills that arrived unread, in the background, with retries
                            (labels, the goods table by its column headings, taxes and totals)
    bills.py                a bill's items and amounts: checking and storing them, and what a save changed
    payment_sheet.py        the payment sheet (Google Sheets): connecting it, its colours, a bill's row
    seed.py                 demo accounts + starter projects (first run only)
    routes/                 auth, projects, deliveries, office, admin, ocr
frontend/
  src/
    App.tsx                 routes per role
    lib/                    api client, session, offline queue, types, status labels, date formatting
    components/             shared UI (headers, status badge, authenticated image, photo viewer, …)
    screens/                Login, Demo, ForgotPassword, supervisor/, accountant/, admin/
android/                    Android app (Trusted Web Activity of the live site); see android/README.md
native-app/                 native mobile app (React Native + Expo), same screens and the same API;
                            beta, not yet on phones; see native-app/README.md
render.yaml                 Render setup (documentation; see note above)
CLAUDE.md                   working instructions for Claude Code
docs/                       this overview, the progress log, HANDOVER.md (where everything and
                            every secret lives), OCR_AI_PLAN.md
```
