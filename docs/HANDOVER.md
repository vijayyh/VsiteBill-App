# SiteVerify — handover: where everything is, A to Z

Written 2026-11-21, when the "new laptop" (Windows user `Vedx6`, used from 2026-10-27 to
2026-11-21 for most of the work and every APK build) was handed over. Everything the project
needs is in this repo **except** the secrets listed in section 2, which must never be in git.
Read this first on any new machine, then [README.md](../README.md) (setup) and
[PROGRESS.md](PROGRESS.md) ("Where we left off").

---

## 1. What lives where

| Piece | Where | Who can change it |
|---|---|---|
| **Code, docs, history** | GitHub `vijayyh/VsiteBill-App`, branch `main` (everything else is merged into it) | Vijay's GitHub account |
| **Website** | Render static site `VsiteBill-App` → https://vsitebill-app.onrender.com (auto-deploys after CI passes) | Render dashboard |
| **API (server)** | Render web service `vsitebill-api` (id `srv-dan76j8ae00c73doirig`) → https://vsitebill-api.onrender.com. Logs: dashboard.render.com/web/srv-dan76j8ae00c73doirig/logs | Render dashboard |
| **Server settings and secrets** | Render → `vsitebill-api` → **Environment** (the master copy of every secret below except the signing key) | Render dashboard |
| **Database** | Supabase project **VsiteBilll-DB** (Singapore, free plan), Postgres via the session pooler | Supabase dashboard |
| **Bill photos** | Supabase Storage bucket `siteverify-bills` (S3 API); the app streams them through `/uploads/…` | Supabase dashboard |
| **Bill reading (OCR)** | Google Cloud Vision API key (`GOOGLE_VISION_API_KEY`); the app caps it at 990 pages/month (free 1,000) | Google Cloud Console |
| **Google sign-in for Drive + payment sheet** | OAuth client in Google Cloud Console (Workspace `sustaniq.in`, consent screen "Internal") | Google Cloud Console |
| **Bills archive** | Google Drive of vijay@sustaniq.in (one PDF per bill, a folder per project) | the connected Google account |
| **Payment register** | Google Sheet **SiteVerify_Demo_Register** (id `1Kxrw73xCv1Y5fSE8TqCH_836Fhm_8ovhqUINXiiRciE`, Sheet1; headings row 3; Status col M, Pay Receipts col O, Priority / Due Date / Days Left / Urgency in Q:T). Real payments: never connect it from a local machine | Google Sheets |
| **Android signing key** | `SiteVerify-android-signing\` (`siteverify-release.jks` + `PASSWORD.txt`). **Not in git. See section 2.** | whoever holds the files |
| **Built APKs** | `native-app/SiteVerify-Beta-<version>.apk` on the machine that built them (git-ignored). Latest: **2.6.0** (code 116). Any version can be rebuilt from git with the signing key | — |
| **Admin logins** | Real admins: Vijay Hanumandla and Pujan Jain. The starter admin "Vijay" (+91 98200 00009) is a demo account: lock it away (Reset or Remove) once the real admins work | the app (Users) |

Demo buttons ("Try the demo" → Site Supervisor / Office / Accountant) work on the live site for
checking it without typing a password.

---

## 2. Secrets: not in git, on purpose

| Secret | Master copy | If lost |
|---|---|---|
| **Android signing key** (`siteverify-release.jks` + `PASSWORD.txt`) | **Only on the machines that have the folder.** Keep at least two copies outside git (e.g. a USB stick and a private Google Drive folder only Vijay can open) | **Cannot be recovered.** A new key means every phone must uninstall the app (losing bills waiting for signal) and install a new one |
| `backend/.env` values (`JWT_SECRET`, Google client id/secret, Vision key, `S3_*`, `DATABASE_URL`) | Render → `vsitebill-api` → Environment | Copy them again from Render (README, setup step 3) |
| Supabase, Google Cloud, Render, GitHub logins | Vijay's accounts | Account recovery with each service |

Never send these by email or chat, never paste them into the repo, issues or Claude chats.

### Before handing a laptop over (checklist)

1. **Back up the signing key folder** (`C:\Users\<you>\SiteVerify-android-signing\`) to two places
   outside git. Check the copy opens: the `.jks` file is about 2–3 KB and `PASSWORD.txt` is readable.
2. Check GitHub has everything: `git status` is clean and `git log origin/main..main` is empty.
3. Optional: keep the latest APK (`native-app/SiteVerify-Beta-2.6.0.apk`); it can also be rebuilt.
4. Then remove the secrets from the laptop: the signing key folder, `backend/.env`, and sign out of
   (or remove) GitHub, Google, Render, Supabase and Claude in the browsers and the Claude app.
   Deleting the whole project folder and `C:\sv\` also removes the local test database and builds.

---

## 3. Setting up the next machine

1. Follow [README.md → Setting up a new machine](../README.md#setting-up-a-new-machine)
   (Git, Python 3.14, Node 22+, `backend/.env` from Render, `flask db upgrade`, `npm install`).
2. For the phone app: JDK 17 + Android Studio (SDK and an emulator), `cd native-app && npm install`,
   then [native-app/README.md](../native-app/README.md).
3. Put the signing key folder at `C:\Users\<you>\SiteVerify-android-signing\` (or pass `-KeyDir`).
   Build an APK with `native-app/scripts/build-release.ps1` (its header lists the steps before it).
4. Open Claude Code in the project folder and say "let's continue". It reads `CLAUDE.md`, and
   `docs/PROGRESS.md` says where things stand.

---

## 4. Working notes (kept on the old laptop by Claude, moved here)

These were Claude's per-machine notes; the next machine's Claude won't have them otherwise.

**How Vijay works**
- Owner of SiteVerify for KH Group / Sustaniq; judges by what he sees (screenshots, the live site,
  his phone), not by code. Gives UI direction with screenshots of what looks wrong.
- **Free plans only** (Render, Supabase, Google Vision's free 1,000/month). Don't propose paid
  upgrades as the fix.
- Says "commit and push" explicitly; until then work stays local. Wants one item at a time when he
  lists several, each tested (all roles, website and phone emulator, light and dark), then pushed
  and checked on the live site before the next.
- Change only what was asked, say exactly which files changed, and report honestly what wasn't
  tested. Ask before touching live data (e.g. the real payment sheet), and undo test changes.

**UI taste**
- Compact over roomy; the app's own rounded pop-up menus, not square native dropdowns.
- Everything branded follows the chosen colour theme (the opening splash stays navy on purpose).
- Dark mode must be readable and contrasting (neutral black, not navy). Status colours keep their
  meaning in every theme. Bright blue with heavy gradients looked "like AI" to him.
- Animations are skippable and never slow down capturing or sending a bill.
- On a PC (Desktop view), use the whole width evenly; nothing cut off at the edges.

**Decisions not to re-argue**
- Admins can see supervisors' and accountants' current passwords (encrypted copies; never admins').
  He chose this after hearing the risks: sites share phones and he relays passwords on WhatsApp.
  If `JWT_SECRET` is ever rotated, the copies show "not known yet" until each person logs in again.

**Lessons that cost time**
- Never start threads or network calls in gunicorn's master process (`when_ready`, module level of
  `gunicorn.conf.py`): on 2026-11-05 it hung every live login for ~45 min while `/api/health` still
  answered. Background work goes in `post_worker_init`. After any server change, test a real
  demo-role login on the live site.
- Render's 750 free hours are **per workspace**; the API's keep-alive uses up to 744. No other free
  web service may run in that workspace (Vijay's `resumepro-backend` was to be moved out; check
  Render → Billing → Free Instance Hours if hours look high). Render's free bandwidth is 5 GB/month.
- When photos stop loading, check the bucket itself first (a GetObject from the local backend):
  on 2026-11-14 Supabase Storage failed for a while with nothing on its status page.
- The emulator's installed debug build can go stale; rebuild it (`gradlew assembleDebug
  -PreactNativeArchitectures=x86_64` in the build copy) before trusting a crash seen on it.
- Some networks can't resolve `*.supabase.co`, which is why photos go through the API.
