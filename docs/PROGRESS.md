# SiteVerify — Progress log

The running record of what's been done and what's next, so work can continue on either machine
(office or home). **Update this at the end of every working session, then commit and push.**

---

## Where we left off

_Last updated: 2026-12-31 (office, afternoon): **automatic crop corners are live on the website** (`661fbc5`, branch
`auto-page-edges` merged into `main`, checked with the demo logins), and **the phone app can update itself from 2.10.2 on**.

**APK 2.10.2 (code 122)** is on the office PC: `native-app/SiteVerify-Beta-2.10.2.apk` (not in git). It has everything so
far, the leaflet fix for the corners, and in-app updates. **It's the last one to send to people by hand.** Don't hand out
2.10.0. **Next:** the user installs it over the old app on one phone, tries the camera and sends a real bill, then shares it.
**The first in-app update is the next version:** build it, put it on GitHub Releases, run `publish-update.ps1`, push
(steps: `native-app/README.md` → Updates). Not tried yet with GitHub itself or on a real phone.

**Building an APK (both PCs now have the key in `C:\Users\<you>\SiteVerify-android-signing`):**
1. Raise `version` and `versionCode` in `native-app/app.config.ts` (the next one: code 123).
2. In `native-app/`: `npx expo prebuild --platform android --no-install`, and wait until it ends.
3. `powershell -ExecutionPolicy Bypass -File native-app\scripts\build-release.ps1` (copies the app to `C:\sv\native-app`
   itself, then builds; 5-17 minutes on the office PC).
4. To test exactly that release on the emulator, add `-Architecture x86_64` (never hand that APK out).

_Earlier that evening (office): **Matched split in two, bill numbers, list views.** Website and
phone app. **The website part is live** (`cce6f47`, checked with the Office demo login); no server or database change.
Phones get it with the next APK. Details: session log.

_Earlier that evening: **"Add to payment sheet" made the whole site unreachable: fixed and
pushed** (`763d916`, CI green, new website seen live; cause and fix in the session log). Checked live with the demo
login: Home, bill lists, a bill with its photo, Payment tab, Payments list with statuses from the real sheet, no errors.
**The server part was deployed by hand by the user** (Render shows `bca0620` live, which includes the fix), and the
same checks passed again on it. **Still to do:** a real approval on live.
**Next:** the user approves one real bill and watches it work. **Check first:** bill 50 (SUS-WLS-01, ₹56,994) may
already have a row in the payment sheet from the failed try; leave it, approving the bill again reuses that row.
At home: `git pull`, build a **new APK** (it has the short form and this fix), try it on real bills.
**Step 4 is postponed by the user** (list below, item 4): don't ask about it again until they bring it up.

_Earlier the same day (office): **real-use upgrade, step 3: short form, and offline bills read when they
arrive.** **Live** (`b61b2f9`, CI green, migration `f7a2d91c4b38` ran, checked with the demo login). Phones need
a **new APK** for the short form (not built; the signing key is on the home laptop); 2.9.0 and older
keep working as before. **Next:** build the new APK at home, photograph a few real bills (still to do for
2.9.0 too), then step 4. **Not tested:** reading on arrival on the live site (it needs a bill to be sent,
and the app can't delete bills), a real phone and camera.
This office PC can run the emulator if Metro and the emulator are used in turns (8 GB RAM).

_Last updated: 2026-12-23: **real-use upgrade, step 2: cropping and the retake stop.** Tested on the
website and in the phone app on the emulator, then **live** (`647f8f0`, CI green, migration
`e5c81a3f7d26` ran, tested with the demo login). APK: `native-app/SiteVerify-Beta-2.9.0.apk` on this
laptop, same signing key. Also fixed: open item (b) below, demo bills alert only the demo accountant.
Details: session log. **Not seen yet:** Google's own scanner screen (the emulator couldn't download
it; the app used the normal camera, as intended) and any real camera. **Next:** the user installs APK
2.9.0 and photographs a few real bills, then step 3 (shorter form). **Bill reader's wrong total fixed
and live** the same night (`8f88a3b`, server only: no new APK needed); see the session log.

_Last updated: 2026-12-22: **real-use upgrade, step 1: bills can't be lost or sent twice.** Live
(`3ed2e10`, CI green, website and API deployed, tested on the live site). Phone app **2.8.0** (code
118) built: `native-app/SiteVerify-Beta-2.8.0.apk` on this laptop, same signing key as 2.7.0.
What changed: see the session log. The agreed order of the upgrade:
1. **Stop bills being lost or duplicated** ✅ live 2026-12-22.
2. ✅ live 2026-12-23. **Scanner:** crop to the page's edges (phone app: Google ML Kit document scanner; website: edge
   finding with draggable corners), and a photo check (blurry, dark, glare, cut off) that stops the
   supervisor and asks for a retake. Proposed: after two retakes, "send anyway", marked for the office.
3. ✅ live 2026-12-30. Shorter form (photo → priority → Send); bills photographed offline read when they arrive.
4. **Postponed by the user 2026-12-30 ("skip this for now but remember it for later").** Security, backups, error alerts:
   - Starter admin "Vijay" may still have the demo password that is readable in the public repo: the user resets
     or removes it in Users (most urgent; can be done any time).
   - Make the GitHub repo private (check first that Render and CI keep working).
   - New keys: photo storage (S3; was pasted in a chat), Google sign-in secret, bill-reading (Vision) key.
   - Automatic backup of the database and photos, with a restore test. Second copy of the Android signing key.
   - A message to the user when the server fails, photo storage is down or a bill can't be read.
5. Better reading of handwritten bills with AI (docs/OCR_AI_PLAN.md).
6. Trial with 2–3 supervisors at one site.
**Next:** the user installs APK 2.8.0 on a phone and tries it: **its new screens have not been seen
running** (this laptop can't run the emulator). Then step 2. Older APKs keep the old queue.
**Open:** (a) two test bills on the live demo project KH-PRJ-014 (ids 80 and 81, "TEST … please
ignore") to delete: the app has no delete. (b) `notify.bill_uploaded` alerts **every** accountant,
so real accountants get alerts about demo bills they can't open (and demo ones about real bills).
(c) Photo storage failed again for ~2 min (see the log): third time; consider moving photos.

_Last updated: 2026-12-11: **payment form and bill type upgrade, phone app 2.7.0.** Live (`a120406`,
CI green, website + API deployed, migration `c23e6cb88068` ran, demo login checked):
- **Bank details in boxes** (account holder, account no., IFSC, bank, branch), checked before
  sending (IFSC format, 6–20 digit account no.). Filled from the vendor's last approval, else from
  the **bill photo** (the reader now reads the "Company's Bank Details" block, `ocr._bank`); a
  warning offers the bill's account when it differs from the remembered one. Vendors are matched
  on a loose name (`bank.vendor_key`: no M/s, Co, Pvt Ltd, case). Old one-block details still work
  and are split into the boxes; old app versions still send one block.
- **TDS rate picker** (No TDS / 0.1% / 1% / 2% / 10%), worked out on the taxable amount (before
  GST), the usual rate per category shown as a hint, never picked for you; the rate is stored
  (`payment_approvals.tds_rate`). Rates to be confirmed by the accountant.
- **Bill type read from the photo** (`ocr._bill_type`: labour/hire/transport lines or labour
  words → service; "Goods and Services" table headings don't count). The supervisor's form takes
  it (camera / CHECK badge) unless they picked one; history records a change from it. Only tested
  on made-up labour bills: real labour bill photos are still wanted.
- Also today: history lists values typed into boxes the photo left empty; Desktop view no longer
  11 px too wide at 1024 px (`f7d5ff1`). IFSC/Bank placeholders shortened (fit on phones).
- **Phone app 2.7.0 (code 117)** built: `native-app/SiteVerify-Beta-2.7.0.apk` on this laptop (not
  in git), signed with the SiteVerify key, arm64. Has everything the website has. `build-release.ps1`
  now finds JDK 17 by itself and no longer stops on Gradle's progress output (PowerShell 5.1).
- **Not done: emulator check of 2.7.0's new screens.** This laptop (7.5 GB RAM, ~0.7 GB free with
  Chrome open) can't run the emulator + Metro: it swapped and the app froze. The same code was
  checked in the browser (phone + desktop, light + dark) and passes tsc/lint. Next: install 2.7.0 on
  a phone and look at a matched bill's Payment tab (don't approve demo bills: it writes the sheet),
  or retry the emulator with Chrome closed.
- Bill 18 (Mehta, 7 Nov) still has its old reading ("23 Transport Charges Hsn @18%"): bills are read
  once, when sent. Checking the new reader on its photo needs the user's OK to download it.

_2026-12-07 (late): second reader fix, for tilted e-invoices whose names were cut on
the left (Mehta Trading bill): names start after each row's own serial number, a "State Name :"
line above the table is no heading, "Hsn @18%" is dropped from names, "3.996.20" reads as 3,996.20.
Pushed (`c59510b`), CI green, live on Render, demo login checked. Nothing half-done.
Photo outage at 22:15 IST was Supabase's own (passed by itself); bucket location fixed in HANDOVER.
Earlier the same day: bill reader fix pushed: GST / round-off lines printed **inside** the
goods table (Tally e-invoices) are read as CGST/SGST/IGST, not as an item; a quantity printed twice
counts once; the table's Total row is then the bill total. Tested end to end locally with a real
MCPL tile bill (send → office review → flag). Since 2026-12-05 evening there is also an opt-in
Antigravity worker workflow (CLAUDE.md → "Worker protocol"). Small open items from the test: the
bill history doesn't list values typed into boxes the photo left empty; desktop view is 11 px too
wide at ~1024 px (sideways scrollbar).

_2026-12-05 (session with **Antigravity Hydrogen**): everything is on `main` and
pushed (commits `167069f`, `db02eb0`, `19a0522`); CI is green and Render is live.
1. **Google Sheet (`SiteVerify_Demo_Register`) fixed & split:** cleaned out stray `IFSC_Code` /
   `Bank_Account_Number` / duplicate columns & rows, restored `A2:T2` headers, widths, `#,##0.00`
   formats, `Status` dropdown on `M`, and conditional colour rules; split `Sheet1` into **`Real`**
   (`PAY-0004`, `PAY-0006`, `PAY-0007`) and **`Demo`** (`PAY-0001`, `PAY-0002`, `PAY-0003`,
   `PAY-0005`).
2. **Demo vs real separation (`167069f`, `db02eb0`):** demo accounts (`DEMO_ACCOUNTS`) only see
   `DEMO_PROJECT_IDS` (`kh-014`, `kh-021`, `sus-006`, `sustaniq-pr-01`); real users never see them
   across `/api/projects`, `/api/deliveries`, `/api/office/stats`, `/api/office/drive`,
   `/api/payments`, and `/api/admin/deliveries`. Demo Drive folders go under `SiteVerify/Demo/`,
   and payment approvals route to the **`Demo`** or **`Real`** sheet tab automatically.
3. **Render 512 MB memory & Drive 403 fix (`19a0522`):** diagnosed 3:08–3:11 PM OOM restarts in
   Render logs; lowered default `GUNICORN_THREADS` from `8` to `4`, added `cache_discovery=False`
   and `gc.collect()` in `drive.py`, and handled `403 insufficientPermissions` in
   `list_shared_drives()`.
**Next:** drag the 4 existing demo folders inside `My Drive > SiteVerify Bills` into a `Demo`
subfolder (or let the next demo Drive upload move them); install **2.6.0** on phones; send real
service (labour) bill photos to tune OCR; check Projects / Review / Payments at full width on the
office PC; fix the phone bill form Vendor scroll above the keyboard; convert live Drive bills to
PDF via admin login; lock away the starter admin "Vijay" once real admins work.

_Previously: end of 2026-11-06 (new laptop). Read this block first; the dated notes under "Earlier notes"
are history._

### Current state (end of 2026-11-06; typography update 2026-11-07)

**Everything is on `main`, pushed, deployed and checked on the live site** (last push 56be37a:
CI green, Render deployed, migration `a15450605f18` ran, live demo login works). Nothing is
half-done. The admin-only screens were not opened on live by Claude (needs the user's own admin
login), only locally and on the emulator.

| Piece | Where / version |
|---|---|
| Website | Render static site `VsiteBill-App` (auto-deploys after CI; check it did) |
| API | Render web service `vsitebill-api`, free plan, kept awake by the keep-alive |
| Database | Supabase **VsiteBilll-DB** (Singapore), free; latest migration `a15450605f18` |
| Photos | Supabase Storage bucket (S3 API), free; **served through the API** (see below) |
| Phone app | **2.7.0** (code 117, 2026-12-11: bank boxes, TDS rate, bill type from photo) `native-app/SiteVerify-Beta-2.7.0.apk`, not in git. Earlier: **2.5.8** (code 113, typography) built 2026-11-07: `native-app/SiteVerify-Beta-2.5.8.apk` on the new laptop (not in git); 2.5.7 had the admin tools. The user's phone still had 2.5.3 when last asked; 2.5.4–2.5.6 were built the same day and are superseded |
| Payment sheet | Google Sheet **SiteVerify_Demo_Register** (Sheet1), connected on the live site |
| Admins | The user is adding real admins **Vijay Hanumandla** and **Pujan Jain** (Users → Add user → Admin). The starter admin "Vijay" (+91 98200 00009) has the public demo password unless changed: once the real admins work, Reset its password (or Remove it) from a real admin account |

**Done on 2026-11-06 (all in website + phone app unless noted; every step tested on the website,
the emulator and then live):**
1. **Photos through the API** (server only): `/uploads/<key>` streams the photo (`storage.open_photo`)
   instead of redirecting to Supabase, whose domain some networks (the new laptop's) can't resolve.
   1-week private cache. Uses Render bandwidth (5 GB/month free; photos ~200–400 KB).
2. **Projects per supervisor** (login security step 1): supervisors see and send bills only to
   projects an admin assigns (Users → Projects: Edit; ticks when adding). Unassigned → 403, photo
   not stored; a waiting bill for an unassigned project stays on the phone until re-assigned.
3. **Password requests** (step 2): supervisors can't change their own password; Profile → "Request
   a new password" alerts the admins; the admin sets one and sends it on WhatsApp outside the app.
   **Any new password logs out every older login** (`users.token_version`).
4. **Easier login + lockout** (step 3): phone number in any format (matched on last 10 digits,
   `phones.py`), last typed number remembered on the device, **5 wrong passwords → 15-minute wait**
   (`throttle.py`, `login_locks`; demo-button numbers exempt). Server refuses to start on Render
   without a real `JWT_SECRET` (Render has one; checked).
5. **Try the demo** (step 4): one button on the login screen → `/demo` page with Site Supervisor and
   Office / Accountant cards.
6. **Admin tools:** type the new password (or "Make one up") when resetting or answering a request;
   Users split into "Your team" / "Demo accounts" (DEMO badge, `seed.DEMO_ACCOUNTS`) with a search by
   name or phone; **Show** a supervisor's or accountant's current password (encrypted copy,
   `password_copy.py`; admins' never kept; older passwords appear after the person's next login);
   **Remove user** (soft, `removed_at`: logged out, can't log in, bills kept) and **Restore**.
7. Phone Overview tiles were one per row on narrow phones: fixed (2×2).

**2026-11-07: typography only** (website + phone app): Inter replaces IBM Plex Sans, and one type
scale (see CLAUDE.md "Typography"). No layout, colour, spacing or behaviour changes. APK 2.5.8 has
it (built and checked 2026-11-07: version 113, Inter in the bundle and font files, live API).

**Earlier this month (still true):** Payments queue with Paid read back from the sheet; light/dark
+ 5 colour themes; motion and the Welcome shown every time logged out; crash card; keep-alive (API
pings itself every 10 min, started in gunicorn's worker, never the master).

**Outage to remember (2026-11-05):** a thread in gunicorn's master hung live logins for ~45 min.
**Never start threads in the gunicorn master; after any server change, test a real demo login on
the live site, not just `/api/health`.**

**Limits to respect (free plans only):**
- Render: 750 free hours/month per **workspace**; the always-awake API uses ≤ 744. `resumepro-backend`
  (another free web service in the same workspace) must be moved out or removed (the user said
  they will). No other free web service may be added there.
- Supabase storage fills first; Vision 990 readings/month cap.

**Security notes:**
- The GitHub repo is **public** and `backend/siteverify/seed.py` has the demo accounts' password.
  The starter admin must not keep it (see the Admins row above). Making the repo private is an
  option (check Render can still pull it).
- Readable password copies exist on purpose (owner's request, trade-offs explained): they depend on
  `JWT_SECRET`; rotating it makes the copies unreadable (shown as "not known yet") until next login.

**Planned, not started: better bill reading (OCR + AI).** Full plan, the decisions still open
(Claude vs Gemini, cost, privacy) and the next steps: [docs/OCR_AI_PLAN.md](OCR_AI_PLAN.md).

**Next (when the user is back):**
1. Install `SiteVerify-Beta-2.5.7.apk` on the phone; check admin Users (Show password, Remove /
   Restore, search, demo section) and the Overview tiles on the real phone.
2. Add the real admins (Vijay Hanumandla, Pujan Jain); then lock away the starter admin.
3. Optional ideas raised but not started: make the repo private; native "stagger" on My bills.

### Earlier notes (history, newest first)

**2026-11-05 (new laptop): live logins broke for ~30 min and were fixed.** The first keep-alive
started its pinger in gunicorn's master (`when_ready`): the worker was forked mid-HTTPS-ping and
inherited a held OpenSSL lock, so checking a password at login hung ("Could not reach the server" /
CORS error); health checks still answered. Fixed in 8e4c260 by starting it in the worker
(`post_worker_init`); demo login checked on the live site. Lesson: never start threads in the
gunicorn master.

**2026-11-05 (new laptop): the API keeps itself awake.** On Render, gunicorn's `post_worker_init`
hook starts `siteverify/keepalive.py`, which calls the server's own public address
(`RENDER_EXTERNAL_URL`) at **`/api/keepalive`** straight away and then every 10 minutes; that
endpoint runs `SELECT 1`, so Render (15-minute sleep) and Supabase (pauses after ~a week idle) both
stay awake. Off with `KEEPALIVE=off`; interval `KEEPALIVE_MINUTES`. Never runs locally or in tests.
Uses ~744 of Render's 750 free hours a month (fine with one free web service).

**2026-11-05 (new laptop): phone app 2.5.3** (code 108) built: `native-app/SiteVerify-Beta-2.5.3.apk`
(not in git), with the themes, motion, Welcome changes and crash card; checked signature
`b0811a73…ffea17c`, arm64, live API. Install it over 2.5.2. Not yet run on a real phone: check
Profile → Appearance → Theme → Same as phone there. **Next: login security.**

**2026-11-04, night (new laptop): crash safety, both apps.** A screen that crashes now shows a
"Something went wrong" card (Try again, Go to home, details for the office; bills waiting for
signal are safe) instead of a blank page or a frozen app. Website live after this push; phones need
APK 2.5.3 (themes, motion, crash safety). **Next (last of the upgrade list): login security.**

**2026-11-04, evening (new laptop): motion, both apps.** The Welcome screen's picture builds itself
after the opening splash (buildings rise, crane comes in, bill drops and is ticked, text rises) and
then idles gently; it follows the chosen colour theme, **shows every time the app opens logged
out** (not just once), and tapping the picture skips to the login page. Web screens fade in, lists
bring cards in one after another, the full-width tabs' active pill glides, buttons press in. All off
with "reduce motion". Website live after this push; phones need APK 2.5.3 (themes + motion).
**Next: crash safety**, then login security.

**2026-11-04, later (new laptop): cleaner look and themes, both apps.** Profile → Appearance has
**Theme** (Light / Dark / Same as phone) and **Colour** (Navy default, Petrol, Evergreen, Graphite,
Terracotta), each a small rounded menu; saved on the device. Every pairing checked for contrast
(≥ 4.5:1). Also: clay stat tiles, taller tabs, bolder titles, one Notice style, login with
Show/Hide password. Light Navy looks as before. Website: live after this push (check the deploy).
**Phone app needs a new APK (2.5.3)**: its `userInterfaceStyle` is now `automatic`, a native setting,
so "Same as phone" only works in a rebuilt app (not checked yet). This is roadmap step 1 of the
user's upgrade list; **next: motion** (animated first-launch screen etc.), then crash safety, then
login security.

**2026-11-04 (new laptop):** office Review now has **Bills | Payments**. Payments lists bills
approved for payment in paying order (priority Critical/High/Medium/Low/Unassigned, then earliest
due date) with Pending / Due soon / Past due / Completed tabs. Due date = bill date + 30 days unless
the office sets one; Paid is **read from the payment sheet's Status** (with the receipt/UTR) and the
app still never writes it. Optional sheet headings Priority, Due Date, Days Left, Urgency get filled
in. Migration 819e50798431 runs on start. All live (website a55f46f, API b12b991, auto-deploy
worked). The demo register now has the four headings in Q3:T3, filled in for the existing bills and
styled like the rest by the app. **Phone app 2.5.2** (code 107) built: `native-app/SiteVerify-Beta-2.5.2.apk`
(not in git); install it over 2.5.1. **Still to do:** mark one bill Paid in the sheet and check it
moves to Completed (Paid read-back only tested against fake sheets); PAY-0003 has no bill date, so
no due date until one is set.

**2026-11-03 (new laptop):** "Invalid or expired token" on Home was a login older than its 7 days
that neither app cleared. Now both apps go to the login screen with a message, and bills waiting
for signal are **kept** (a refused login used to delete them) and send after logging in again.
**Phone app 2.5.1** (code 106) is built on this laptop (signing key copied here) and includes
multi-page bills: `native-app/SiteVerify-Beta-2.5.1.apk` (not in git). Install it on the phones
(over 2.4.0; skip 2.5.0). Website: deploy VsiteBill-App after this push (auto-deploy keeps failing).

**2026-10-29 (new laptop):** a bill can now have **several pages** (up to 10), read as one bill,
and **Android back** goes to the previous screen in both apps. Website and API: live once Render
deploys (database migration fe0b20c7c18e runs on start). **Phone app: needs a new APK (2.5.0)**
for multi-page and its back fix; 2.4.0 keeps working (one page per bill). This laptop has no
signing key, so build it on the home PC. Not yet checked: a real phone's camera, real Drive upload
of extra pages, the migration on a live Postgres (checked as generated SQL only). See session log.

**2026-10-27 (new laptop):** bill reading had stopped on live because Google turned billing off on
the Vision project (`BILLING_DISABLED`: India tax info missing, UPI payment method not authorised).
The user added the tax info (GSTIN, accepted) and authorised UPI AutoPay; Vision works again. The
₹500 budget is **alerts only** (Google has no spend cap or per-day quota for Vision), so the server
now stops reading bills after **990 readings a month** (`OCR_MONTHLY_LIMIT`), staying inside the
free 1,000. A read bill with no printed total now gets its total worked out (taxable + GST, marked
"check"). Server-only: no website or APK update needed. A third machine (new laptop) is set up:
web app, API and the native dev build on an emulator; see the session log.

**State at the end of 2026-10-17 (home PC):** `main` is pushed and live (website and API checked
after the deploy), and everything passes: 179 backend tests, web lint/build, native tsc/lint. The
live site was checked with the demo roles (all supervisor and office screens, bill reading on two
real bills), and a full bill flow (send with reading → office match → alerts) passed on the local
web app and in the phone app on the emulator. Latest phone app: **2.4.0** (code 104),
`native-app/SiteVerify-Beta-2.4.0.apk` on the home PC (OneDrive), not in git.

**Bill reading on live, fixed the same night (2026-10-17):** reading a bill with many items crashed
on live (fcb0a8d: text longer than its Postgres column), and a curved photo's table total became an
extra empty item (06b5307). Both are server-only: live, no website or APK update needed. The user
chose **no AI** for bill reading (free and private): the rules are improved bill by bill, so **send
real bill photos that read wrongly, especially handwritten ones** (kept in `Bill-Samples/`, never
in git).

**Next (the user):**
1. Install `SiteVerify-Beta-2.4.0.apk` on the phones (installs over 2.3.0).
2. On phones that use the website: Camera settings → turn off HEIF / "High efficiency", so gallery
   photos are JPEG (HEIC conversion was removed; see below).
3. Still open from before: change the live admin password; delete the two extra `*_DATABASE_URL`
   lines from the office `backend/.env`; on or after 2026-10-19 check the live site still logs in
   (Render deletes its old database); rotate the Google OAuth secret and Vision key.

**HEIC photo conversion removed again (2026-10-17 night), at the user's request.** It had been
added that day (server conversion, then also a decoder on the phone), but the user doesn't want
the free server or phones doing photo conversion. Photo handling is back exactly as before
7b77613: photos are shrunk to a 2000 px JPEG on the phone when the browser can open them,
otherwise sent as they are. **So a HEIC picked from the gallery shows no preview and isn't read
on the website**; the fix on the phone is Camera settings → turn off HEIF / "High efficiency"
photos (the camera button always gives JPEG). The phone app (native) is unaffected: it saves every
photo as JPEG itself. Kept from the same work: screens retry by themselves after "Failed to fetch"
(web live; native in APK **2.4.0**, built 2026-10-17, `native-app/SiteVerify-Beta-2.4.0.apk` on the
home PC). See the session log.

**Bill reading (OCR) fixed on three real bills (2026-10-17), pushed to `main`.** The user found the
vendor filled with a tagline ("(We Supply the all type electrical Materials)" instead of SHREE
SIDDHI VINAYAK ELECTRICAL). The parser (`backend/siteverify/ocr.py`) was fixed for that and for
everything else wrong on the same bills; see the 2026-10-17 OCR session log. **Checked in the running apps on 2026-10-17 (home)** with the two older sample bills (the three new
bills' photos are only on the office PC). Still to do: upload one of the new bills on the live site
from a phone.

**The live database moved to Supabase (2026-10-16), free.** Render's free Postgres expires on
2026-10-19, so all data was copied to a new free Supabase project **VsiteBilll-DB** (Singapore,
`ap-southeast-1`, same city as the Render API) and Render's `DATABASE_URL` now points at its
**session pooler**. All 13 tables were verified identical, the live site shows every bill, photo
and item, Supabase receives the app's queries and the old database has no connections (see the
session log). The old Render database is untouched and is the fallback until it expires on the
19th (put its URL back in `DATABASE_URL` to switch back); after that it's gone. Things to know:
- **Supabase free projects pause after about a week with no use.** Daily use keeps it awake; if
  it pauses, the app can't log in until it's resumed in the Supabase dashboard.
- **Backups:** check what Supabase → Database → Backups offers on the free plan; if there's no
  downloadable backup, take an occasional export from a PC (`pg_dump`, or the copy script used
  for the move).
- `backend/.env` on the office PC has `OLD_DATABASE_URL` / `NEW_DATABASE_URL` lines (used for the
  copy). `NEW_DATABASE_URL` is the **live** database's password: delete both lines once you no
  longer need them.
- The original Supabase project (VsiteBilll App, Sydney) still holds the bill photos; unchanged.
- **Checked the same day on the live site, all roles**, including a full test bill (sent, OCR,
  matched) that was then deleted again: everything works on Supabase. See the session log.

**Next (the user):** change the live admin password (open item 14); delete the two extra
`*_DATABASE_URL` lines from the office `backend/.env`; on or after 2026-10-19, open the live site
once to confirm it still logs in after Render deletes its old database. Then the free uptime
pinger and the security items (open items 1, 3, 13).

**The office PC is now in sync with home (2026-10-16):** `main` pulled, backend deps installed,
local database at 9e1dcf0e6229, frontend and native-app `npm install` done, and the office
`backend/.env` has the `GOOGLE_*` keys. Tests, lint, build, typecheck all pass; the Bill /
Payment tabs were checked on the web app and on the emulator's dev build (see the session log).
No code changed. **The office still can't build a signed phone APK** (the signing key is only on
the home PC, open item 9); `SiteVerify-Beta-2.3.0.apk` from home is still the latest and matches
`main`.

**The payment sheet is live** (2026-10-13): the office approves a matched bill for payment and it
becomes a row in the Google Sheet payment register (SiteVerify_Demo_Register), which colours rows
by Status for the payment manager. The user reconnected Google and connected the sheet on the live
site the same day. Later that day the review screen got two tabs (**Bill** and **Payment**), and
approving was made safe against repeats (see the session log). Native app **2.3.0** has both
(`native-app/SiteVerify-Beta-2.3.0.apk`, home machine only). On the other machine: `git pull`, then
`flask db upgrade` in `backend/` if it hasn't run there since 9e1dcf0e6229.

**Switching to the office PC (2026-10-16):** everything is on GitHub (`main`). On the office PC:
1. `git checkout main` and `git pull`.
2. `backend/`: `.venv\Scripts\python -m pip install -r requirements.txt`, then
   `.venv\Scripts\flask db upgrade` (brings the local database up to 9e1dcf0e6229, the payment
   sheet tables).
3. `backend/.env`: make sure it has `GOOGLE_VISION_API_KEY`, `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET` (copy from Render → vsitebill-api → Environment; use the new values if
   they've been rotated). The other keys as in the README.
4. `frontend/`: `npm install`. `native-app/` (only if working on the phone app): `npm install`,
   and see `native-app/README.md` (JDK 17, Android SDK, the signing key folder copied over).
5. Start the previews (`siteverify-backend`, `siteverify-frontend`) and check the review screen's
   Bill / Payment tabs locally.

APKs are only on the home PC (`native-app/SiteVerify-Beta-2.3.0.apk` is the latest, in OneDrive).

**Next (the user):**
1. ~~Duplicate row for bill MRL/26-27/158~~: done 2026-10-13, the leftover row was deleted; the
   bill's PAY-0001 row is now row 4 (the app still says "row 5" for this one bill, harmless).
   Render's logs from 2026-10-13 ~8:49 PM would show why its first try failed.
2. Replace the Google OAuth client secret (it was pasted into chat on 2026-10-13): Google Cloud →
   Credentials → SiteVerify client → Add secret → update Render `GOOGLE_CLIENT_SECRET` and the home
   `backend/.env` → delete the old secret. Same for the Vision key (pasted 2026-10-10).
3. Install `SiteVerify-Beta-2.3.0.apk` on a phone and check the Bill / Payment tabs.

**Render didn't auto-deploy pushes on 2026-10-10** (Auto-Deploy "After CI Checks Pass", CI passed,
no deploy started; on 2026-10-13 it did deploy by itself). Deployed by hand then ("Manual Deploy → Deploy latest commit" on
`vsitebill-api` and on the static site `VsiteBill-App`). **After every push to `main`, check
Render's Events**; if no deploy starts, deploy by hand and check Render's GitHub connection.

**State:** `main` is pushed and live.
The new **native mobile app** (React Native + Expo) was merged into `main` on 2026-10-07, in its
own top-level `native-app/` folder; nothing outside that folder changed except docs. It is not
installed on a real phone yet.
- Roadmap steps 1 (migrations), 2 (photo storage), 5 (tests), 6 (CI/CD) and 9 (scaling) are done.
  Steps 3, 4, 7 and 8 were skipped for now.
- The browser-based Android app (`android/`, v1.0.1) is still the one on phones. It shows the live
  site, so web deploys reach it automatically. **iPhone:** Safari → Add to Home Screen; not yet
  checked on a real iPhone.
- **Native app:** every screen of all three roles is built and was checked side by side against
  the web app on the emulator (local backend, test data deleted afterwards): layout within 1–2 dp,
  frosted glass, camera, gallery, offline queue and auto-send, review match/flag, alerts, admin
  users/projects/password resets. Typecheck and lint are clean. A signed release APK is built:
  `native-app/SiteVerify-Beta-2.0.0.apk` (git-ignored). See `native-app/README.md` and the
  2026-10-06/07 session log.

**Other next steps:**
1. ~~Before 2026-10-19: upgrade the Render Postgres~~: done 2026-10-16, moved to Supabase (free).
2. **Try the native app on a real phone:** install `native-app/SiteVerify-Beta-2.0.0.apk`. It
   installs next to the current app and uses the live server. Compare the two; if it's good, build
   the production variant so it replaces the current app.
3. Decide on the offline gap both apps share (open item 10).
4. **Back up the Android signing key folder** (open item 9). Without it the app can never be
   updated.
5. Decide on the free-plan sleep (open item 5), then deal with the security items 1 and 3.
6. **iPhone (open item 11):** for now iPhone users add the website to their home screen. The
   native iPhone app waits on the user getting an Apple Developer account.
7. Later: roadmap steps 3, 4, 7 and 8; open item 12 (small app differences).

**Not in git, so not on the other machine:** the APK files (`native-app/SiteVerify-Beta-2.0.0.apk`
and `android/*.apk`, home machine only), the signing key folder (open item 9), `backend/.env`
and the local `backend/siteverify.db` (each machine has its own), `node_modules` and the backend
`.venv` (reinstall per machine), and the release-build copy at `C:\sv\native-app` (home only).

**Home machine setup (done 2026-10-05):** the project is the `Sustaniq Vsite App` folder on the
OneDrive Desktop. Python 3.14.7, backend venv, `npm install`, local SQLite migrated.
`backend/.env` has empty values (copied from the template), so Google Drive doesn't work locally
on this machine until the `GOOGLE_*` values are filled in from Render. Git identity is set for
this repo only. Native app tooling (added 2026-10-05/06): JDK 17 in `C:\Users\vijay\.jdks\`, the
Android SDK with NDK 27, and the emulator `SiteVerify_Pixel` (Android 15).

**Office machine native setup (done 2026-10-09):** JDK 17 in `C:\Users\ADMIN\.jdks\`, Android SDK
in `C:\Users\ADMIN\AppData\Local\Android\Sdk` (platform 36, build-tools 36.0.0, NDK 27.1), user
env vars `JAVA_HOME`/`ANDROID_HOME` + PATH, emulator `SiteVerify_Pixel` (Windows Hypervisor
Platform turned on). The office PC has 7.8 GB RAM: build the dev app for the emulator CPU only,
from `native-app/android` in PowerShell (about 18 min the first time, quick after that):
`.\gradlew.bat app:assembleDebug "-PreactNativeArchitectures=x86_64" "--max-workers=3"`, then
`adb install -r app\build\outputs\apk\debug\app-debug.apk` and start Metro with
`EXPO_PUBLIC_API_BASE=http://10.0.2.2:5000` + `npx expo start --dev-client`. **The office
`backend/.env` has the `S3_*` values filled in**, so local uploads from the office go to the
production photo bucket; blank them in the environment when creating test bills.

### Open items (most urgent first)

0. **Free-plan limits to watch (checked 2026-10-16; skipped for now by the user).** Supabase free:
   database 26 MB of 500 MB (only ~0.6 MB is app data, the rest is Supabase's own; ~5–10 KB per
   bill, so years of room); **photo storage 22 MB of 1 GB, the first limit to hit**: 10 photos, of
   which the 3 from 2–3 Oct are full size (18.3 MB); newer ones ~600 KB (2000 px, JPEG 0.8), so
   1 GB ≈ 1,700 bills. When storage nears ~50%: (1) re-save the 3 old photos smaller (frees ~17 MB;
   back up first), (2) 1600 px / 0.75 in both apps after an OCR check (~3,000–4,000 bills per GB),
   (3) drop Supabase copies of photos already in Drive after 6–12 months, (4) Cloudflare R2 (10 GB
   free). Render free: 750 instance hours/month shared by all free web services in the workspace,
   5 GB bandwidth, 500 build minutes, 512 MB RAM (ran out once on 2026-10-13); no card on file, so
   no charges. Vision: first 1,000 reads/month free, then ₹143.98 per 1,000; ₹500/month budget
   that only sends alerts (Vision has no spend cap or per-day quota). The real limit is the app's:
   990 readings a month (`OCR_MONTHLY_LIMIT`, counted by Google's Pacific-time month), then the
   form is typed in. Local and live servers share the same Vision project but count separately,
   so keep local test readings few.

1. **Security: demo admin password is public.** The GitHub repo is public and
   `backend/siteverify/seed.py` contains the demo accounts' phone numbers and password. Production
   was seeded with those accounts on 2026-10-02, so anyone reading the repo can log in to the live
   admin panel. Fix: change the production admin's password, and/or make the repo private (GitHub →
   Settings → General → Danger Zone → Change visibility).
2. ~~Render Postgres (`vsitebill-db`) expires 2026-10-19~~: done 2026-10-16. The live database is
   now Supabase VsiteBilll-DB (Singapore, free). See "Where we left off".
3. **Rotate the Supabase S3 access key.** It was pasted into a chat. Create a new key in Supabase
   (Project Settings → Storage → S3 access keys), update it on Render and in `backend/.env`, then
   delete the old one.
4. ~~Reconnect Google Drive on production~~: done. It's connected to `vijay@sustaniq.in` (My
   Drive), with folders for all 3 projects (checked 2026-10-03).
4b. ~~After a deploy, people keep seeing the old version until they reload once more~~: fixed
   2026-10-03 with an "A new version of SiteVerify is ready — Update" banner (see session log).
5. ~~Free-plan sleep~~: done 2026-11-05 with the built-in keep-alive (`siteverify/keepalive.py`,
   `/api/keepalive` every 10 min from gunicorn's `post_worker_init`). Watch Render's free hours:
   only one free web service may live in this workspace (see "Current state").
6. **OCR: live on the web app since 2026-10-10; native app 2.1.0 built 2026-10-11.** The
   original plan, kept for reference. Goal: when a supervisor photographs a bill, the
   vendor / item / quantity / PO fields fill themselves in. Plan:
   - Run OCR **on the server** behind a swappable `extract(photo)` function (e.g.
     `OCR_PROVIDER=google|custom`), with a new endpoint the bill form calls. The app and APK don't
     change when the provider changes.
   - Start with **Google Cloud Vision**. Later the user wants to **train their own OCR model**.
   - From day one, store what the OCR read next to what the accountant finally confirmed. Every
     matched bill becomes a labelled training example. Switch providers once the own model matches
     Google on past bills.
   - With no signal, OCR can't run on the server: the supervisor types the fields as today, or the
     server fills them once the queued bill sends. Existing hooks: `quantityLowConfidence` and the
     review screen's DOUBLE-CHECK badge.
   - An own model needs a bigger server than Render's free plan (likely a separate service).
7. ~~Bill photos are 5–7 MB each~~: fixed in step 9 (photos are now shrunk on the phone before
   upload). The 3 bills uploaded before that are still full size.
8. Tidy-up (Supabase storage is now confirmed working on production): `render.yaml` still declares the old
   `delivery-uploads` disk, which is no longer needed.
9. **Back up the Android signing key.** `C:\Users\vijay\SiteVerify-android-signing\` (home machine)
   holds `siteverify-release.jks` and `PASSWORD.txt`. It's not in git by design. Copy it somewhere
   safe (a USB drive or a password manager). To build the app at the office, copy it there
   securely too. The native app's release builds use the same key (see `native-app/README.md`).
10. **Offline: screens can't load data they haven't loaded yet (web app and native app alike).**
   The project list and project pages are fetched live and not kept on the device. With no
   signal, a supervisor can only capture a bill from a project screen that was already open:
   opening "Add bill" or a project shows "Failed to fetch" (the web then bounces to Home). Queued
   bills do save and send themselves when the signal returns (checked on the emulator in airplane
   mode). Fix, in both apps: keep the last project list on the device and use it when offline.
   Waiting on the user's go-ahead, since it changes behaviour.
11. **iPhone.** An APK only installs on Android, and iPhones can't install apps from a shared file.
   Today: iPhone users open the website in Safari → Share → Add to Home Screen (not yet checked on
   a real iPhone). Native iPhone app, when wanted: the same `native-app/` code, plus an Apple
   Developer account ($99/year), built with a Mac or Expo's cloud build (EAS Build, works from
   Windows), and handed out through TestFlight (invite by email; best start for a company team),
   an unlisted App Store listing, or Apple Business Manager. It needs iPhone-specific work and
   testing first, e.g. the frosted glass is tuned for Android (`intensity={1}` in
   `src/components/Frost.tsx` would show almost no blur on iPhone). Waiting on the user's decision
   (discussed 2026-10-07).
12. **Small differences found in the 2026-10-09 side-by-side check** (none fixed yet):
   - Native app: Cancel on the "Add a bill" sheet goes back a screen; the web goes to the project
     page (`native-app/src/app/supervisor/projects/[projectId]/upload.tsx`, line 26). The user
     said leave it for now.
   - Native app: after logging out and in as someone else, the alert badge briefly shows the
     previous user's unread count until the next poll (`src/lib/notifications.ts` keeps the count
     across logins; the web has the same code but reloads).
   - **Web and app: login needs the phone number typed exactly as stored, with spaces**
     (`+91 98200 00009`); `9820000009` is rejected. Fix on the server: compare digits only.
   - Local dev only: in the Vite dev preview, bill photos don't load from the local backend (the
     dev service worker's `/uploads` CacheFirst rule fails the fetch). Live photos load fine.
13. **Admin Overview: listing Shared Drives returns 500** (seen 2026-10-16, not caused by the
   database move). `GET /api/admin/drive/shared-drives` → Google 403 "insufficient authentication
   scopes" on `drives.list`, although the stored grant includes `drive.metadata.readonly`. Saving to
   My Drive works; only the Shared Drive choice can't load. Fix options: have the endpoint answer an
   empty list (or a clear message) on that 403, or request a broader Drive scope (not wanted).
14. **Change the live admin password** (`demo1234` is in the public repo and was pasted in chat on
   2026-10-16): admin Profile → Change password, done by the user.

---

## Production-readiness roadmap

From the "SiteVerify — Complete Technical Guide & Production Roadmap" doc
(https://claude.ai/code/artifact/b63f0fa5-c550-4459-85e0-6646b4a24850).

| # | Step | Status |
|---|------|--------|
| 1 | Database: real migrations (Flask-Migrate/Alembic), Postgres in production | ✅ Done 2026-10-02 |
| 2 | File storage: bill photos in S3-compatible object storage (Supabase) | ✅ Done 2026-10-02 |
| 3 | Secrets management review | Skipped for now |
| 4 | Auth hardening: rate-limit login, short-lived tokens + refresh, lock down CORS | Skipped for now |
| 5 | Automated tests (pytest) | ✅ Done 2026-10-03 |
| 6 | CI/CD: GitHub Actions runs tests before deploy | ✅ Done 2026-10-03 (Render setting: see log) |
| 7 | Monitoring: Sentry, structured logs, uptime checks | Skipped for now |
| 8 | OCR on bill photos | ✅ Web app live 2026-10-10; native app 2.1.0 built 2026-10-11 (2.2.0 adds the payment sheet) |
| 9 | Scaling | ✅ Done 2026-10-03 (see log) |

---

## Session log

Newest first. Each entry: what changed, what was verified, anything left half-done.

### 2026-12-31 (later still): the phone app offers its own updates (2.10.2)
- **Why:** the user had to send the APK to everyone for every version.
- **How:** the app reads `app-update.json` from the website; a newer version shows a card on Home and a row in Profile → About. The
  APK comes from GitHub Releases (Render's memory and traffic stay free), by itself on Wi-Fi, after a tap on mobile data. It
  resumes, is checked (size, sha256), then Android's install screen opens. New: `modules/app-updater`, `lib/appUpdate.ts`,
  `components/UpdateBanner.tsx`, `scripts/publish-update.ps1`.
- **Tested on the emulator** (release builds, a pretend update server): 2.10.2 updated itself to a pretend 2.10.3 and stayed logged in;
  a download cut off at 20 MB resumed; an altered file was refused; a cancelled install could be tried again; Wi-Fi started the
  download by itself; light and dark; an unfinished bill was still there after installing over the app.
- **Found and fixed on the way:** Expo runs every plain `AsyncFunction` on one queue for the whole app, so a slow download held up
  saving, cropping and logging in. It now runs on `Dispatchers.IO`; cropping and logging in during a slow download work.
- Google Play Protect may offer to scan the app before installing ("Scan app", or More details → Install without scanning).
- **Website, live check of the crop** (made-up bill, nothing sent): corners on the page, dragging, "This photo is blurry", My bills, office demo.

### 2026-12-31 (later): first photos from a real phone; a leaflet beside the page no longer stretches the crop
- **Google's scanner works on the user's phone** ("Take a photo" in the phone app: finds the page, takes the photo, offers crop and
  filters). It belongs to Google Play services, so the website can't have it; the website uses our own corners.
- The user's photo wasn't cropped on the **live website: it still has the old finder** (`main`); the new one is on this branch.
- On that photo the new finder first got the page right, then `widened` pushed the left and top out to the photo's edge, because of the
  print on a leaflet beside the page. Now a side with a clear paper edge (support >= 0.8) that was pushed out more than 20 points but
  less than a quarter of the photo goes back (`findPage.ts` and `PageFinder.kt`).
- **Measured, right / part cut off:** 100 new photos 75/11 -> 77/10; 100 new with a printed sheet beside the bill 42/11 -> 44/11; the
  300 used for tuning 220/28 -> 228/29; bills filling the photo unchanged. Website and Kotlin within 1.2 % on 301 photos.
- **Checked** on the website screen (local): the user's photo cropped to the page; blurred, very blurred and dark copies stopped with
  "Retake photo". Lint, types, build. A very blurred photo says "We can't see any writing", not "blurry".
- The phone app's copy of this change needs a new APK (2.10.1 doesn't have it). It only matters there for gallery photos and phones
  without Google's scanner.

### 2026-12-31 (afternoon): the release tested on the emulator; black photo on the crop screen fixed; APK 2.10.1
- **Found:** on the crop screen the photo stayed black while the corners were right. expo-image loads everything through a few
  shared threads (3 on the emulator); on a weak signal the bill thumbnails still downloading hold them all, so a photo
  that is on the phone itself has to wait. Not from the new corners: the same code since 2.9.0.
- **Fixed:** photos on the phone (crop screen, bill form, unfinished and waiting bills) use the new
  `components/LocalPhoto.tsx` (React Native's own Image, a separate queue). The website doesn't have this problem.
- **Proven:** through a relay that slowed the downloads to a trickle, 2.10.0 showed a black photo and 2.10.1 the bill.
- **Checked on 2.10.1** (a release build for the emulator, live site, demo logins, nothing sent or approved): installs over
  2.10.0; Home, My bills, a project, Alerts, Profile; corners, dragging, reading a bill, unfinished bills kept and deleted;
  a sideways-stored and a 48 MP photo; office Home, Review, Matched 7 / Payment sheet 5, the four views, a bill and its Payment tab,
  Payments. Types and lint.
- `build-release.ps1 -Architecture x86_64` builds the same release for the emulator.

### 2026-12-31: APK 2.10.0 built on the office PC; build script fixed (office, branch `auto-page-edges`)
- The build failed three times for three reasons: it was started while the copy still ran; the copy command in our notes
  (`robocopy /XD build`) left out 102 `build` folders that packages need (MODULE_NOT_FOUND; at home probably hidden by an older
  full copy); and Gradle, started from a normal terminal, couldn't see the Android SDK, which on this PC is in the
  Claude app's private storage.
- `build-release.ps1` now copies by itself (skipping only what Gradle made), finds the SDK in either place and uses
  `--no-daemon`.
- **Checked:** signature (`b0811a73…ffea17c`), 2.10.0 / 120, arm64, live API address, all 34 screens and 129 screen texts,
  the new edge finder; types and lint. Not opened on a phone (the emulator can't run an arm64 APK).

### 2026-12-30 (night): crop corners find the bill's edges (office, branch `auto-page-edges`)
The user: the corners appeared on the photo's border and had to be dragged to the bill every time.
- **Cause:** the old finder only accepted a page clearly brighter than its background on all sides, and otherwise
  kept the whole photo. Coloured copies and white paper on light tables always failed.
- **Fix:** `findPage.ts` rewritten, `PageFinder.kt` the same step by step. It looks for lines in colour (not only
  brightness), scores four-sided outlines by how well each side parts paper from background, and checks them
  against the writing. Two steps protect the bill's content: `widened` moves a side out when print lies just
  beyond it, `pastBand` moves it past a dark header strip. When unsure it still keeps the whole photo.
  The screens and dragging are unchanged.
- **Measured on 200 made-up photos not used for tuning** (deliberately hard backgrounds): right 143 (old: 38),
  a little too much table 13, **part of the bill cut off 18** (old: 2), whole photo kept 26 (old: 154). Of 60 photos
  where the bill fills the picture, 54 stay whole, 4 are hardly cropped and 2 are cropped wrongly.
- **Real bills** (demo bills' photos on the live site, looked at in the browser only): bills framed completely,
  two kept whole. An early version cut the right side and the last line of one; the user spotted it, fixed.
- Kotlin and website agree on 240 photos (largest gap 0.8% of the photo).
- **Checked:** website photo screen (automatic corners, drag, No crop / Crop) and phone app on the emulator (the same,
  plus Use photo); website lint and build, phone app types and lint. Backend not touched, its tests not run.
- **Known limits:** white paper on white, papers lying on papers, and bills that run out of the picture can be
  a little off or keep the whole photo: drag the corners. Photos of other things sometimes get a box.
  Not tried on a real phone camera; where Google's scanner opens, it finds the edges itself.

### 2026-12-30 (later that evening): Matched / Payment sheet, bill numbers, list views (office)
- **Asked by the user:** a bill added to the payment sheet should leave Matched like a finished task; numbers on matched
  bills; views like Windows Explorer's.
- **Matched tab in two parts** ("Matched" and "Payment sheet", with counts) in the office's Review, a project's bills
  and the admin's Bills: `lib/matched.ts` (a bill with a `payment` is in the second part). It shows its Pay ID there.
- **Bill numbers:** a matched bill shows `#17`, its own id, so it never changes and is the same everywhere (website,
  phone app, every list). Numbers skip where bills aren't matched yet. Searching "#17" finds it.
- **Views:** List (as before), Large photos, Tiles, Small list (`components/BillViews.tsx`, `lib/listView.ts`), one choice
  for all three lists, remembered per device. The Payments tab and the supervisor's lists are unchanged.
- **Website:** coming back from a bill returns to the tab you were on (`lib/useKeptState.ts`); it used to jump
  to the first tab. The phone app already did.
- **Checked** with a throwaway server and a pretend sheet: approving a bill moves it (website and emulator), all four
  views, empty parts, search; website in light, dark, phone and desktop view; phone app on the emulator as office (light, dark)
  and admin (dark). Website lint and build, native types and lint pass. Test data deleted.
- **Live check** (`cce6f47`, Office demo login, looking only): Matched 12 = 7 + 5 in the payment sheet with their Pay IDs,
  numbers, all four views with real photos, back from a bill keeps the tab, no failed calls. Not done live: adding a
  bill to the real sheet (the user's to do), and the admin's Bills (needs the user's login).

### 2026-12-30 (evening): "Add to payment sheet" took the whole site down (office)

- **Seen by the user on live:** "Could not reach the server" on Add to payment sheet, then "Loading…" and
  "0 bills" on every screen after a reload.
- **Cause (measured here with Google faked; Render's own log not seen):** googleapiclient's Sheets client takes
  ~50 MB and ~0.5 s CPU to build, and one approval built it 6 times (opening Payments built it several times too).
  One approval: 107 → 242 MB, ~3 s CPU; four at once: 871 MB peak. Render free has 512 MB and a small share of a
  CPU, one process for everybody. Same kind of failure as the 2026-12-05 memory restarts.
- **Fix:** `payment_sheet._call` sends plain requests (`drive.google_session`), one Google sign-in per request, 30 s
  timeout. Now one approval: ~143 MB peak, ~0.3 s CPU; four at once: 191 MB. The requests were compared with the ones
  Google's library builds: identical. The photo bucket's client is made once, not per photo.
- **Trying again is safe:** if the server stops after writing the row but before saving, the next approval
  finds that row by the bill's Drive link (`leftover_row`) and reuses it and its Pay ID.
- **Outages look like outages (website + phone app):** `useApiGet` keeps `loading` while it retries (also on
  5xx), counts show "–" instead of 0, and `ServerNotice` says "The server isn't answering. Trying again…".
  Screens no longer jump to Home when the server is down.
- **Checked:** all backend tests, website lint + build, native tsc + lint; in the browser with a test server
  killed right after writing the row: message, gallery, reload, recovery by itself, second try = still one row
  (dark, light, phone and desktop view). The phone app passed the same test on the emulator (crash, message, recovery,
  second try = one row). **Not checked before the push:** the real Google Sheet, throwaway Postgres (the locks themselves didn't change).
- **Live check** (`763d916`): demo login as Office; reading the real sheet works. No approval was made on live: it
  writes a real row. Bill 50 can't be seen from the demo login (demo and real projects are kept apart).

### 2026-12-30: Step 3 of the real-use upgrade: short form, bills read on arrival (office)
- **Form (website and phone app):** photo → payment priority → Send. Only the priority is required. What was read
  shows as a few lines under "Bill details (optional)"; "Check or change" opens the full editor. Send tapped
  during the reading waits up to 8 s for it, so a photo with no writing is still stopped.
- **Server:** a bill sent before its photo was read is stored at once and read in the background
  (`readings.py`, table `waiting_readings`): 4 tries, 5 min apart, survives restarts. Fills only
  empty fields, never what someone typed. No writing found → marked unclear for the office. The "New
  bill" alert gets the vendor's name once it's known.
- **Office:** notices while a bill is being read or when it couldn't be; CHECK marks now show here too, since
  the supervisor no longer has to check. If the office was already typing, that is kept, and "Use what the
  photo says" is offered. History shows "Photo read after the bill arrived" (SiteVerify · Automatic).
- **Verified:** full backend suite (13 new tests); website lint and build; phone app types and lint. With a
  throwaway database and a stand-in reader: online, Send during reading, no signal → arrives → read,
  signal lost and back while the form is open, no writing, reader down, last try failing, office typing
  meanwhile. Website: phone and desktop, light and dark. Phone app on the emulator: the same main flows with the
  signal really off, light and dark. Test data deleted.
- **Live check** (`b61b2f9`): demo login, a made-up bill read right by Google's reader in 1.4 s (total 12,980.00;
  not sent, draft deleted), office review of an existing test bill.
- **Not verified:** see "Where we left off". In the built-in browser pane, photos under `/uploads/` don't load
  (the pane blocks the requests; they load in the phone app and outside the pane).

### 2026-12-23: Bill reader: total and GST from a summary under the Amount column
- **Cause (`ocr.py`):** with "Taxable Amount / CGST / SGST / Total" printed under the right-hand columns,
  the plain "Total" was taken for the goods table's Total row, so the GST lines above it counted as a
  row's Tax Type cell and were skipped: no GST, and total = taxable (or taxable = total).
- **Fix:** `_summary_under_table` reads such a summary, and is used **only when it adds up** (items or
  printed taxable + GST = printed total, within ₹1) and the table has no tax columns. If the GST is
  printed but doesn't add up, the taxable amount and total are marked CHECK. Other bills read as before.
- **Verified:** 9 new tests (8 layouts, tilted too; 1 that doesn't add up); full backend suite; CI green;
  live site with the demo login: 3 made-up bills read 11,000 + 990 + 990 = 12,980, blurry photo still
  stopped, office home opens, no errors. No bill was sent. The real samples in `Bill-Samples/` were not
  re-read (that sends them to Google Vision).

### 2026-12-22 (late): Step 2 of the real-use upgrade: cropping, photo check, retake stop
- **Website:** a photo opens a crop screen (`PhotoReview.tsx`): the page's edges are found
  (`lib/findPage.ts`), corners can be dragged, "No crop" keeps it whole; the page is straightened
  (`lib/cropPhoto.ts`). `lib/photoCheck.ts` stops blurry, dark, glare, too small and blank photos: only
  Retake is offered. After the third bad photo in a row, "The bill itself is unclear, use it anyway".
  All on the device, no libraries, works offline.
- **Server:** `/api/ocr/bill` answers `unreadable` when it finds fewer than 5 words; the form then asks for a
  retake and blocks Send until the supervisor chooses. Bills kept anyway are marked
  (`photo_unclear`), and the office sees a warning on the review screen.
- **Phone app 2.9.0 (119):** own module `native-app/modules/bill-scanner`: Google's document scanner
  (only once Google has downloaded it, else the plain camera, so no signal never blocks), and the same
  page finder and photo check in Kotlin. Same answers as the website's on 138 comparisons.
- **Alerts:** demo bills alert only the demo accountant, real bills only the real ones.
- **Tested:** all backend tests; website lint, build; the whole flow in a browser (crop, drag, 3 bad photos,
  use anyway, second page, reload, send, office warning on phone and desktop). Limits were tuned on only
  5 real bill photos, blurred and darkened on purpose: real site photos may need them adjusted.
- **Known limit:** white paper on a white or pale marble surface often isn't found, or keeps some
  background: drag the corners. In the phone app Google's scanner does this instead.
- **Phone app on the emulator** (local test server): edges found, blurry stopped, corner drag, second page,
  "use it anyway" after 3, no signal (saved, then sent itself once in ~6 s, marked unclear, one alert to the demo
  accountant), unfinished bill kept after the app was killed, office warning. An offline photo that is
  sharp but isn't a bill passes on the phone; only the server's reader catches it.
- **Live site:** update banner, blurry stopped, crop, bill read, and a sharp picture without writing is
  caught by the server (Send blocked). Nothing was sent, so no new test bills. **Reader bug seen:** on the
  made-up bill the total was read as 11,000 (the taxable amount) instead of 12,980. Fixed next (entry above).
- **Building on this laptop:** close other programs first (7.5 GB RAM: Metro and the C++ step failed for lack of
  memory). Emulator test build: `EXPO_PUBLIC_API_BASE=http://10.0.2.2:5000`, arm64, `-Pexpo.useLegacyPackaging=true`
  (else it can't find libreactnative.so), and cleartext allowed in the copied manifest only.

### 2026-12-22: Step 1 of the real-use upgrade: bills can't be lost or sent twice

- **Found:** the waiting queue deleted a bill on any server error except 401/403 (e.g. a photo-store
  outage); a bill whose answer got lost was stored twice; an unfinished form was lost when the app
  closed; no project list without signal; the phone app didn't wait for a waiting bill's photo copy.
- **Server:** `deliveries.client_id` (unique, migration `d4b7f0a92c15`): the same bill sent again
  answers 200 `alreadySent` and stores nothing. Photo store down → 503, not 500. Tests: `test_send_once.py`.
- **Both apps:** a bill is saved on the device first, then sent, and only leaves it once the server
  confirms it. Server errors: tried again after 20 s, 40 s… up to 10 min. Refused (400, 404, 413):
  kept, with Try again / Delete. Send waits 20 s at most, then carries on in the background.
- **Unfinished bills** (`lib/drafts.ts`, `UnfinishedBills`): the form saves itself; Continue / Delete
  on Home and the project screen. Phone app also recovers a photo taken as Android closed the app.
- **Projects kept on the device** (`lib/savedProjects.ts`), cleared on every login and logout.
- **Packages:** `npm audit fix` in `frontend/`: 13 issues → 5 (both critical ones fixed). Left: glob /
  minimatch / workbox via vite-plugin-pwa, and sharp; build tools only, their fixes are breaking.
- **Verified:** all backend tests; website lint and build; on the real build: lost answer, 500, 400,
  cold start with the server off, reconnect, Try again, Continue, two pages, double tap on Send,
  phone + desktop dark. Phone app: tsc, lint, bundle, and its queue / draft / saved-project code run
  against real SQLite and files. **Not verified:** the phone app's screens on a device; two
  copies arriving at the very same moment on Postgres (tested on SQLite with a simulated race).
- **Live test (`3ed2e10`):** unfinished bill survived a reload; bill 80 hit a real photo-storage
  outage (~19:30:50–19:32 IST, uploads and photos all 503, Supabase's status page all green), waited
  on the device and sent itself at the 4th try; bill 81's answer was cut off after it was stored, the
  resend got 200 `alreadySent`, one copy kept; office sees bill and photo; the site opens offline
  with the projects (checked in Chrome: Claude's browser pane refuses the live service worker).
- Render's dashboard wasn't checked (not signed in in the pane); the deploy was confirmed by behaviour.

### 2026-12-11 — History + desktop fixes; payment bank boxes, TDS rate, bill type from photo; app 2.7.0

- **`f7d5ff1`** (live): history lists a value typed into a box the photo left empty ("empty →
  ₹3,600"); amount/quantity labels wrap their EDITED badge instead of pushing the Desktop view
  11 px wide at 1024 px. pytest, lint, build; checked in the browser (1024 desktop, 375 phone).
- **`a120406`** (live, migration `c23e6cb88068`: `payment_approvals.tds_rate`,
  `vendor_bank_details.fields`, both nullable): new `backend/siteverify/bank.py`; payment defaults
  return `bank` / `bankSource` / `photoBank` (old `bankDetails` text kept for old apps); approve takes
  `bank` boxes or the old text, and `tdsRate`. Reader: `_bank` (right on the Mehta and
  MCPL bills, MCPL's first of two accounts; "CORPORATION" is not an IFSC) and `_bill_type` (all 4 real samples stay goods). 17 new tests
  (`test_bank_details.py`). Web + native forms; supervisor form takes the read type. Checked in the
  browser with temporary local records (deleted after: rows and photo): photo fill, remembered vs
  bill warning + "Use it", wrong IFSC stopped before sending, 1% / 2% TDS, phone + desktop, light +
  dark. Live: demo office, bill 17's Payment tab (not approved).
- **App 2.7.0 (code 117)** built and signature-checked; build script fixes (JDK path, PS 5.1).
  Emulator check not possible on this laptop (out of memory, app froze); see "Where we left off".

### 2026-12-07 (late) — Bill reader: cut-off item names on a tilted e-invoice; photo outage

- **Live check of the earlier fix** (demo office): fine. Then the real Mehta Trading bill (live
  bill 26, 2 pages, read on 4 Dec by the old reader) showed names cut on the left ("Pvc Pipe 10'"
  for "25mm Black Pvc Pipe 10'", "Helmet", "Machine Arc", one empty), "Goods and Services" glued to
  item 1, "Charges Hsn @18%", and no CGST.
- **Causes and fixes (`ocr.py`):** the buyer's "State Name : Maharashtra" line sat in the table's
  heading band, and its ":" was taken for the column before Description, so names started at
  x≈250. "Label : value" lines above the Qty heading are now never headings. A heading's second line
  ("Goods and Services") a little lower than the band joins the heading. Each row's name now starts
  just after that row's own serial number (the leftmost number on the row, nearest in height), so
  a leaning photo neither cuts names nor eats a leading "7" ("7 Cutting Wheel"). A trailing
  "Hsn @18%" / "HSN: 996791" is dropped from names. "3.996.20" (comma read as a dot, one group
  only) is read as 3,996.20; "R315.182.066.12" (two cells in one word) still isn't.
- **Verified:** the real bill (both pages, read once with Vision; photos downloaded from the
  Supabase bucket with a 1-day signed link into `Bill-Samples/`) now gives all 17 lines with full
  names, CGST = SGST = 3,996.20, taxable 46,930, total 54,922. The other three real samples read
  exactly as before. 2 new tests (made-up names; both fail on the old reader); full suite passes.
  Bill 26 on the live site keeps its old reading (bills are read once, when sent).
- **Live:** pushed as `c59510b`; CI green; Render "Deploy live" ~23:03 IST; a "Try the demo"
  login (Site Supervisor) worked afterwards. Supabase storage logs: last 500 at 22:21:05, all
  requests fine after that; both bill-26 photos load through the live API (22:55).
- **Photo outage 22:15–22:21 IST:** Supabase Storage answered GetObject with InternalError; it
  recovered by itself (no quota near, S3 on, key present). HANDOVER corrected: the bucket is in the
  **VsiteBilll App** project, not VsiteBilll-DB; quick-check steps added.

### 2026-12-07 — End-to-end test with a real bill; bill reader fix for GST lines inside the table

- **Local end-to-end test** with a real MCPL (Manoj Ceramic) tile e-invoice as the demo supervisor
  on KH-PRJ-014: photo read in ~5 s, sent, office saw it at once (alert, pending count, Urgent),
  history listed the supervisor's corrections, Confirm match correctly refused (no PO), Flag worked.
  No console or server errors. Test bill, photo and alerts deleted afterwards; the photo is kept in
  `Bill-Samples/` (git-ignored) for tuning.
- **Reader bugs found and fixed (`ocr.py`):** the GST and round-off lines inside the goods table
  (above its Total row) were glued into a fake second item; the item's quantity printed twice
  ("55 pc / 55 pc") doubled the delivered quantity; CGST/SGST stayed empty; the Total row (GST
  included) became the taxable amount. Now: GST lines are read wherever they are (inside the table
  only left of the Qty column, so a "Tax Type: IGST" cell isn't one; "Central/State/Integrated GST"
  wording too); they never join an item's name or give a quantity; a repeated quantity with no
  rate/amount right under an item merges into it; with GST inside the table, taxable = the items'
  sum and total = the Total row.
- **Verified:** 4 new tests in `tests/test_ocr_layouts.py` (made-up names; the 3 bug ones fail on
  the old reader); all 46 reader tests and the full suite (324) pass; the other two real samples in
  `Bill-Samples/` read exactly as before; the MCPL bill re-read in the app fills every box correctly.

### 2026-12-05 (evening) — Antigravity worker workflow (opt-in), Shared drives tests

- **Headmaster + worker setup** (same pattern as the video studio): Claude briefs, the Antigravity
  CLI `agy` (Gemini 4 Hydrogen) codes, runs the checks and fixes its own failures, Claude verifies.
  **Opt-in only**: used when the user asks; otherwise Claude works alone. Files: `AGENTS.md` (worker
  rules, auto-loaded by agy), `worker/delegate.ps1` (runs a brief, step-by-step live log),
  `worker/watch.ps1` (watch the worker live in a terminal), `worker/brief_template.md`,
  `worker/LOG.md`; CLAUDE.md → "Worker protocol"; install steps in HANDOVER.md → 3a. The worker's
  permissions are in `~/.gemini/antigravity-cli/settings.json` (per machine, not in git).
- **First worker task (01):** tests for `GET /api/admin/drive/shared-drives` on Google 403 / 500 /
  a normal list (`tests/test_office_drive.py`). Worker: Hydrogen Low, 1 round, 8 min, full suite
  320 passed. Claude reviewed the diff, re-ran the file, moved its imports to the top.
- CLAUDE.md: gunicorn note corrected to 4 threads.
- Still open from the morning: are any real bills on the starter projects now treated as demo
  (KH-PRJ-014, KH-PRJ-021, SUS-PRJ-006)? If so they're hidden from real office/admin views.

### 2026-12-05 — Sheet cleanup, demo vs real separation, and Render memory fix (Antigravity Hydrogen)

- **Tooling used:** Antigravity (Gemini 4 Hydrogen) with the `gsheets` plugin (`vijay@sustaniq.in`) and Chrome DevTools browser verification. Work was done on branch `issues`, tested locally + in CI, merged to `main`, and verified live on Render.
- **Google Sheet (`SiteVerify_Demo_Register`) cleanup & split:**
  - Fixed distorted layout caused by stray `IFSC_Code` / `Bank_Account_Number` / duplicate `Payee Name` columns and stray rows (`B12:E14`), which had shifted `PAY-0006` and `PAY-0007` and broken formulas (`#VALUE!`).
  - Restored `A2:T2` headers, merged/left-aligned `A1:T1` legend, moved filter to Row 2, moved `Status` dropdown to `M`, cleared invalid validation on `⚠ Duplicate Check` (`P`), restored the 7 conditional colour rules, formatted `G:K` as `#,##0.00`, and filled `PAY-0007` `Date Added` (`2026-12-04`) and `Site` (`SUS-WLS-01 · Walkeshwar-LandSend`).
  - Renamed `Sheet1` → **`Real`** (`PAY-0004`, `PAY-0006`, `PAY-0007`) and duplicated it as **`Demo`** (`PAY-0001`, `PAY-0002`, `PAY-0003`, `PAY-0005`).
- **Demo vs real project & bill separation (`167069f`):**
  - `backend/siteverify/access.py`: added `DEMO_PROJECT_IDS = {"kh-014", "kh-021", "sus-006", "sustaniq-pr-01"}`, `is_demo_user()`, `world_project_ids()`, and `filter_by_visible_projects()`. Demo accounts (`DEMO_ACCOUNTS`) only see `DEMO_PROJECT_IDS`; real users never see `DEMO_PROJECT_IDS` (while supervisors' own bills remain in "My bills").
  - Updated `routes/deliveries.py`, `routes/office.py`, `routes/payments.py`, and `routes/admin.py` to enforce the same separation across cross-project lists, stats, payments, and admin views.
  - Updated `tests/test_project_assignments.py` (added `test_demo_and_real_projects_stay_separate`) and `tests/test_bill_permissions.py` (real-world isolation).
- **Drive `Demo/` subfolder & `Real`/`Demo` sheet tab routing (`db02eb0`):**
  - `backend/siteverify/drive.py`: `_ensure_project_folder` places `DEMO_PROJECT_IDS` inside `SiteVerify/Demo/` (and moves existing demo folders from root into `Demo/` on next use); `routes/office.py` filters `/api/office/drive` folder links by `world_project_ids`.
  - `backend/siteverify/payment_sheet.py` & `routes/payments.py`: `_tab_titles()` / `_tab_for()` resolve **`Real`** (matching `"Real"` or `sheet.gid`) and **`Demo`** dynamically without needing a DB schema change or Admin reconnect; `add_bill`, `clear_row`, and `fill_paying_columns` route to **`Demo`** vs **`Real`** by `delivery.project_id in DEMO_PROJECT_IDS`; `next_pay_number` and `read_payment_statuses` check both tabs.
  - Added tests in `tests/test_payment_sheet.py` and `tests/test_office_drive.py`.
- **Render 512 MB OOM & Drive `403` fix (`19a0522`):**
  - Diagnosed 3:08–3:11 PM IST `"Failed to fetch"` / `"Could not reach the server"` errors via Render Events & Logs: two OOM restarts (>512 MB) during `OCR` + upload + Drive/Sheets burst, plus a `500` (`insufficientPermissions`) on `GET /api/admin/drive/shared-drives`.
  - `backend/gunicorn.conf.py`: lowered default `GUNICORN_THREADS` from `8` to `4`.
  - `backend/siteverify/drive.py`: added `cache_discovery=False` to `build("drive", "v3", ...)`, added `del photos, pdf; gc.collect()` after Drive upload, and caught `HttpError 403` in `list_shared_drives()` to return `[]`.
- **Verified:** full backend `pytest` suite (`exit code 0`), `frontend` `npm run lint` & `npm run build`, `native-app` `npx tsc --noEmit` & `npx expo lint`, GitHub Actions CI (`47501712296`, `47504037496`, `47507646291`), Chrome inspection of `SiteVerify_Demo_Register` (`Real` and `Demo` tabs), and live site `https://vsitebill-app.onrender.com` via **Try the demo → Office / Accountant** (`200` on `/api/health`, `/api/auth/login`, `/api/payments`, `/api/office/drive`, `0` console errors).

### 2026-11-21 — Laptop handover: everything in GitHub, docs brought up to date

- Checked: `main` is pushed (nothing unpushed, no stashes); the four old remote branches have no
  commits that aren't in `main`. Only git-ignored files are left on the laptop: `backend/.env`
  (master copy on Render), the local test database, `native-app/*.apk` (rebuildable), and the
  generated `native-app/android/`, `frontend/dist/`, caches. Outside the repo: the signing key
  folder (the one thing that can't be recovered: back it up) and `C:\sv
ative-app` (build copy).
- New `docs/HANDOVER.md`: what lives where (GitHub, Render ids, Supabase, Google Cloud, Drive, the
  payment sheet, admins), the secrets and where their master copies are, a checklist before handing
  a laptop over, setting up the next machine, and Claude's per-machine notes from this laptop
  (owner's working style, UI taste, decisions, lessons).
- New `native-app/scripts/build-release.ps1` (was only in a temporary folder): builds the signed
  APK, reading the key alias/password from `PASSWORD.txt` without printing them.
- README (handover link, signing key and APKs in the "not in git" table, Python 3.13+), native
  README (build script, version table in order, status), PROJECT_OVERVIEW (bill type, workers,
  supervisor's priority and the due date it gives, Desktop view, one PDF per bill), CLAUDE.md.

### 2026-11-14 (later) — Desktop view fills the screen

- The screens beside the sidebar fill the width with even margins (`PhoneShell`: max 1680 px,
  was 1180 px centred, which left an empty band on a wide office monitor). Office (and supervisor)
  Home: projects as a 3-column grid on Desktop instead of a cut-off strip, shorter project cards,
  the review banner and Drive card the same height, six latest bills. Phone view unchanged.
- Checked at 1600 and 1920 px wide (light and dark) with the live demo data in a local build.

### 2026-11-14 — Six fixes from the owner's review; phone app 2.6.0

1. **Photos "could not load":** not a page-2 bug. Supabase Storage answered "Internal Server
   Error" for every photo for a while (its status page showed nothing), then recovered. Now: the
   API answers 503 (not 500) when the bucket fails; the web and phone apps retry a photo by
   themselves (3 s, 6 s, 12 s…), the review screen says "The photo is not loading. Trying again…",
   and the full-screen viewer has **Try again**.
2. **Sums check:** each row checks Quantity × Rate = Amount (service rows: Workers × Days × Rate),
   within ₹1; the Items heading counts rows that don't add up; the Amounts box checks the items'
   total against the taxable amount. Warnings only (they don't block sending or matching).
3. **History** on the review screen is a button that opens and closes (closed at first).
4. **Goods or service bill:** `deliveries.bill_type` (goods | service) and
   `delivery_items.workers` (migration `1a2117355b19`). The supervisor picks it; the office can
   correct it (recorded in History). Service rows: workers, days/hours, unit, rate, amount. The
   reader (ocr.py) also takes a Days/Hours column when there's no Qty column, and a
   Workers/Labour/Persons column; a reading with workers switches the form to Service. Only tested
   on a made-up labour layout: real service bill photos still needed.
5. **Payment priority chosen by the supervisor** before sending: Urgent / This week / This month /
   Later (stored as the old critical/high/medium/low, so older apps keep working; only the names
   changed, also in the payment sheet's Priority column). It sets the due date
   (`bills.due_date_for`, from the day it's chosen, IST): Urgent = that day, This week = its
   Sunday, This month = its last day, Later/none = bill date + 30 days as before. The office sees
   it on the lists and the Payment tab and can change it (the due date moves; recorded in History).
   The office's manual due-date box is gone. Paying order is unchanged (priority, then due date).
6. **Desktop view:** the sidebar shrinks to icons and back (remembered per PC; the screens spread
   wider); the review screen shows the bill photo big beside the details (`BillPhotoPanel`: page
   arrows, thumbnails, zoom by buttons / wheel / double-click, drag, full screen on the same page).
- Checked: 314 backend tests (23 new); website on this PC against a local server (photos on local
  disk) as supervisor and office, and on real live demo bills read-only; phone app on the emulator
  (fresh debug build) against the local server as supervisor and office. Dark mode on both; light
  mode on the website. Test bills, photos and alerts deleted afterwards.

### 2026-11-09 (later) — Home tiles open their list; filter-tab crash fixed; phone app 2.5.10

- **Supervisor Home tiles** (Sent today, Waiting for signal, Flagged by office) now open My bills
  on the matching tab (`?show=today|waiting|flagged`). My bills has a new **Today** tab. A filter
  tab that is off the edge of the strip scrolls into view (web `FilterTabs`, native `FilterTabs`).
  Native My bills applies the tile's filter when the screen comes into view (`useFocusEffect`), then
  clears the parameter so the same tile works again after the filter was changed by hand.
  Office Home tiles are unchanged (still plain numbers).
- **Phone-app crash fixed (was in 2.5.9 and probably earlier):** tapping any filter tab closed the
  app. React Native 0.86 on Android crashes (`IllegalArgumentException` in `LinearGradient`) when
  `experimental_backgroundImage` is switched off on an existing view. The selected tab's gradient
  is now its own layer that is added/removed; same fix for the bottom bar's centre button (Review
  for office), which dropped its gradient while its screen was open.
- Checked: website in the preview (all three tiles, light and dark); emulator with a fresh 2.5.9
  debug build against the local backend, dark mode: every tile, repeat tile after a manual change,
  manual tab taps, office Review ↔ Home ×2, no crashes; selected tab looks as before. Light mode on
  the phone app not checked. Web lint (28 warnings, as before) and build OK; native tsc/lint OK.
- The emulator's installed debug build was 2.4.0 (stale native code); it was rebuilt from
  `C:\sv
ative-app` (`gradlew assembleDebug -PreactNativeArchitectures=x86_64`, ~8 min).

### 2026-11-09 — Desktop view for office and admin; mouse scrolling; black dark mode (new laptop)

- **Desktop view (website only, same URL):** `lib/layout.ts` picks Phone view (the phone column, as
  always) or Desktop view (left sidebar `DesktopNav` instead of the bottom bar, content up to
  1180 px). Automatic = Desktop view for office and admin on a screen ≥ 1024 px; supervisors and
  phones get Phone view. Switch: "Desktop view" button (top right, PC only) / "Phone view" in the
  sidebar / Profile → Appearance → Layout (shown only on screens ≥ 768 px). Never Desktop view below
  768 px or logged out. Saved per device (`siteverify.layout`).
- Screens use `desk:` Tailwind classes (apply only under `<html data-layout="desktop">`), so Phone
  view can't change. Office: Home (counters row, review banner + Drive card side by side, 2-column
  latest bills), Review / Payments / project bills / Projects in 2 columns (Projects 3 on a wide
  screen), **a bill opens with its photo on the left (stays in view) and the details on the right**;
  Payment tab side by side. Admin: Overview counters in one row on top, Drive + Payment sheet side by
  side, requests in 2 columns; Users, Projects, Bills in 2 columns; Add user / Add project forms
  ≤ 560 px. Supervisor's add-bill sheet centres over the content in Desktop view.
- **Sideways strips on a PC** (`lib/useSideScroll.ts`): mouse wheel moves one card per notch (page
  scrolls on at the ends), mouse drag (no accidental tap after a drag). Project strips, filter tabs,
  page thumbnails. Touch untouched.
- **Dark mode is neutral black** (was bluish navy), web and phone app: `#0a0a0b` page, `#161618`
  cards; accent colours unchanged; light mode unchanged.
- Checked locally: every office/admin/supervisor screen in Desktop view (no crash, no console
  errors), light + dark, phone size unchanged (no switch, bottom bar), Profile Layout menu, real
  mouse wheel and drag. Found and fixed: drag could throw when the button was already released;
  supervisor project cards were too wide in Desktop view. Tests 291 passed; web lint (no new
  warnings) and build; native tsc + expo lint. Test bill (no photo, never uploaded) deleted.
- **Phone app 2.5.9** (code 114) built on the user's request for the black dark mode:
  `native-app/SiteVerify-Beta-2.5.9.apk` on the new laptop (not in git).

### 2026-11-07 (evening) — Drive: one PDF per bill; old bills converted (new laptop)

- Multi-page bills used to land in Drive as separate images (total on the last page, apart from
  the rest). Now "Save to Drive" uploads one PDF per bill, pages in order (single page too), photos
  embedded unchanged (`bill_pdf.py`, Pillow added). Fallback to separate images if a page can't be
  read as an image. 7 + 4 new tests (pypdf in requirements-dev).
- One-off admin endpoint `POST /api/admin/drive/convert-to-pdf` ({limit, after} → {results, after,
  remaining}) turns bills already in Drive as images into PDFs (same name, same folder) and moves the
  old images to Drive's trash (recoverable 30 days).
- Supabase (2026-11-07, free plan): storage 24 MB / 1 GB, DB 26 MB / 500 MB, egress 0.11 / 5 GB.
  Storage fills first (~3,000–4,000 pages ≈ 3 months at ~40 pages/day). Proposed, not built: delete
  Supabase copies of bills older than ~60–90 days that are already in Drive. Org has 3 projects
  (free plan: 2 active).

### 2026-11-07 (later) — Plan for better bill reading written down (new laptop)

- Discussed improving bill reading for varied layouts, handwriting, sideways and multi-page bills
  (11 sample photos from the user, kept off the repo). Agreed direction: Google Vision OCR first,
  an AI model fills the form from the OCR text, the photo goes to the AI only when checks fail or
  text looks handwritten, math checks + "double-check" marks. Provider undecided (Claude Haiku vs
  Gemini; Pro subscriptions don't include API use). Written up in `docs/OCR_AI_PLAN.md`. No code.

### 2026-11-07 — Typography: Inter and one type scale (new laptop)

- The user's brief: typography only (font family, size, weight, line height, letter spacing),
  nothing else. Inter on web and native; every text size one step up a fixed scale; 700 kept for
  page titles and big numbers, other bold → 600; small-caps section labels → 18 px section
  headings; review quantities 26/700; badges 13; bottom nav 12; counter bubbles unchanged.
- Checked before/after on the website (light + dark: login, demo, supervisor home/add bill/alerts,
  office home, bill review, project bills, review list, profile, admin overview/users/projects/bills)
  and the emulator (dark: same roles). Fixed one regression: PO numbers cut off in bill cards
  (web smaller size, native shrink-to-fit). Two local test bills used for the review screens were
  deleted. Old IBM Plex packages removed. Lint/build/tsc/backend tests pass.
- Then APK 2.5.8 (code 113) built on the user's request: bundle uses Inter (no IBM Plex), live API.

### 2026-11-06 (end of day) — Docs brought up to date; stopping here (new laptop)

- "Where we left off" rewritten as one current-state block; PROJECT_OVERVIEW (roles, login,
  photos streamed, tables, endpoints, files) and CLAUDE.md gotchas (logins/passwords, testing as
  admin) updated. Nothing half-done. Next: install APK 2.5.7, add the real admins, lock away the
  starter admin.

### 2026-11-06 (late night) — Admin sees passwords; remove/restore users (new laptop)

- As in "Where we left off" (the owner asked for both after hearing the trade-offs). 10 new tests.
  Local check, website and phone app (emulator): Show matched the real password, Remove → login
  refused → Removed list → Restore → login works; light and dark. Temporary local users removed.
  `cryptography` now pinned in requirements (was only there through google-auth). APK 2.5.7 built.

### 2026-11-06 (late) — Admin: typed passwords, demo accounts apart, user search; tile fix (new laptop)

- As in "Where we left off". Tests: 4 new (typed password ×3, demo flags). Local check, website:
  typed password on a request and from Users (short one greyed out), Make one up, search by name /
  number / no match, light and dark. Phone app (emulator, also narrowed to 360 dp): tiles 2×2,
  typed password on a request, Make one up from Users, sections, badges, search. Temporary local
  users removed, demo passwords restored. APK 2.5.6 built.

### 2026-11-06 (night) — Login security step 4: Try the demo page (new laptop)

- As in "Where we left off". Local check, website: login → Try the demo → both roles open their
  home; light and dark. Phone app (emulator): Welcome → Log in → Try the demo → Supervisor and
  Office open; hardware back returns to login; dark mode checked. Step 3 checked live first
  (supervisor demo login; office login with "9820000002").
- Pushed (fdac020), live checked in the user's Chrome: login shows "Try the demo" → demo page →
  Office and Supervisor both open their homes. APK 2.5.5 (code 110) built and signed; bundle
  checked (demo page, phone hint, password request, live API; no local address).

### 2026-11-06 (evening) — Login security step 3: any phone format, wrong-password wait (new laptop)

- As in "Where we left off". 20 new tests (`test_login_step3.py`). Local check, website: office
  number typed "+91 9820000002" + Enter → in; number remembered after logout; 5 wrong passwords on
  the admin number → "Too many wrong passwords. Try again in 15 minutes…"; demo button unaffected.
  Phone app (emulator): hint shown, Go key logs in with the unspaced number, remembered after
  logout. Local lock row removed.

### 2026-11-06 (later) — Login security step 2: password requests, logout on reset (new laptop)

- As in "Where we left off". 8 new tests (`test_password_requests.py`); old-migration tests now
  seed with `seed_old_schema()` (conftest); `seed_if_empty` checks only `users.id`, so it can run
  before `flask db upgrade` adds columns (it would otherwise break the start command on Render).
- Local check, website: supervisor request → admin alert + Set new password → the old login is
  refused with the new notice → new password works; office change keeps this login, ends the other;
  dark mode. Phone app (emulator): supervisor request → "Waiting for admin" → resolved → logged out
  with the notice; office Profile still has Change password. Local test rows removed, demo
  passwords restored.
- Pushed (498d4b0), CI green, live checked in the user's Chrome: Profile shows "Request a new
  password" (not tapped: it would alert the real admin), a login from before the deploy still
  works, fresh Office and Site Supervisor demo logins work, photos load. APK 2.5.4 (code 109)
  built and signed; bundle checked (new text, live API).

### 2026-11-06 — Login security step 1 (projects per supervisor); photos through the API (new laptop)

- **Project assignments** (backend, web, native), as in "Where we left off". 12 new tests
  (`test_project_assignments.py`) incl. the migration's data step; upgrade/downgrade/upgrade checked.
  Walked through locally on the website (admin, supervisor, office) and on the emulator; test
  bill, alerts, reading and its photo in the live bucket deleted; Ramesh back on all 3 projects.
- **Photos through the API:** found because the new laptop's network can't resolve
  `*.supabase.co` (the user's phone could, on another network). 4 new tests
  (`test_photo_serving.py`); a real 379 KB photo from the live bucket streamed through the new
  route (read-only check). 241 backend tests pass.
- Step 2 followed the same day (entry above). APK 2.5.4 built after step 2.

### 2026-11-05/06 — Live checks: keep-alive logs, Paid read-back, final pass (new laptop)

- **Render logs:** the fixed keep-alive started once at 10:17:30 (instance `lc6t`) and pinged
  `/api/keepalive` → 200 at 10:17:31 and 10:27:31. The broken version (`jf4pd`) shows repeated
  start lines (hung workers being replaced) and 503s from pinging before Render routed to it.
- **Paid read-back on the real sheet (with the user's OK):** SiteVerify_Demo_Register row 6
  (PAY-0003) Status → Paid, Pay Receipts → TEST-UTR → the live Payments showed it under Completed
  ("Paid Today, 10:40 AM", "Ref TEST-UTR"). Both cells cleared again → back under Pending after
  the app's once-a-minute read. Sheet and app as before.
- **Render billing:** Hobby plan, no card; 5.28 / 750 free hours, 20 MB / 5 GB bandwidth, 6 / 500
  build minutes. Workspace also has `resumepro-backend` (free web service) → the user will move or
  remove it.
- **Final live pass:** Welcome + tap to skip, Office and Supervisor demo logins, Office home (real
  data), Payments, Profile; no errors. Phone app 2.5.3 installed by the user ("Same as phone" still
  to be tried on the phone).

### 2026-11-04 (night) — Crash safety (new laptop)

- **Web:** `components/CrashGuard.tsx` (error boundary + `CrashCard`) around each screen inside
  App.tsx's path-keyed `ScreenFade` (moving on clears it) and around the whole app in `main.tsx`.
  A stale-code load error after a deploy reloads the page instead.
- **Native:** `components/CrashCard.tsx`, exported as Expo Router's `ErrorBoundary` from
  `app/_layout.tsx`; reads safe-area insets without the hook (no provider needed).
- **Verified:** a deliberate crash in Alerts (removed afterwards) on the web preview and the
  emulator: card shown, Go to home back to a working home screen. Web lint/build, native tsc/lint.
  In a dev build the red dev overlay shows first; the card is underneath (release builds show only
  the card).

### 2026-11-04 (evening) — Motion; Welcome every time logged out (new laptop)

- **Web:** `index.css` "Motion" section: Welcome `wa-*` keyframes (held paused while `#sv-splash`
  is up, via `:has`), `.screen-in` (opacity only, so fixed bottom bars don't move; App.tsx
  `ScreenFade` keys it by path), `.stagger` lists, and a global `prefers-reduced-motion` switch-off.
  `PageTabs` has an absolutely placed gliding pill. New `--color-brand(-2)`: the theme's deep colour
  in both modes, for the Welcome picture.
- **Native:** `components/WelcomeArt.tsx` (the drawing as stacked Reanimated layers, starting when
  `lib/flags.ts` `useIntroDone()` says SplashIntro has finished), `ItemIn` in `ui.tsx` on the Review,
  gallery, project and Payments lists, gliding pill in `PageTabs`, `colors.brand`.
- **Welcome:** the "seen once" flag is gone; logged-in users still skip it; native "Get started" /
  "Log in" now push the login page so back returns to Welcome.
- **Verified:** web lint/build, preview (Welcome sequence after the splash, Terracotta/Petrol,
  tap-to-skip, back from login, pill lands on the tab, stagger delays); native tsc/lint, emulator
  (Welcome sequence, pill glide, Payments list). Not rerun on the emulator: the last two Welcome
  tweaks (theme colours, tap to skip). Not yet staggered on native: My bills and the home screens.

### 2026-11-04 (later) — Light/dark and colour themes; cleaner look (new laptop)

- **Web:** colours are tokens in `index.css`; `:root[data-theme="dark"]` and `:root[data-accent="…"]`
  swap them, set by `src/lib/theme.ts` (localStorage `siteverify.theme` / `siteverify.accent`) and
  before first paint by a script in `index.html`. The brand colour is split into a fill
  (`accent`, white text on it) and `accent-ink` (links/icons on the page), so dark stays readable.
  New tokens: `card`, `edge`, `line`, `solid`, `danger`, `badge`. Glass, `clay` and the page wash use
  variables. Shared `Notice` in `ui.tsx`.
- **Native:** `lib/theme.ts` reads the saved choice synchronously (SecureStore) as the app starts and
  builds `colors` from it; `lib/appearance.ts` saves and calls `reloadAppAsync` (no intro, back to
  Profile). `components/MenuSelect.tsx` is the rounded menu. Helpers `surface()`, `edge()`, `line()`,
  `accentShade()` replace fixed rgba whites. `app.config.ts` `userInterfaceStyle: 'automatic'`.
- **Verified:** web lint (28 old warnings, 0 errors) and build; all 25 web screens scanned in dark
  for leftover light panels / dark text; native tsc and lint; emulator: light Navy, dark Navy,
  dark/light Petrol, menus, Payments, Profile, login. Local test bills deleted.
- **Not checked:** "Same as phone" on a real build (needs APK 2.5.3).

### 2026-11-04 — Payment priority and due dates (new laptop)

- **Data:** `deliveries.payment_priority`, `deliveries.due_date`; `payment_approvals.sheet_status`,
  `paid_at`, `payment_reference` (migration 819e50798431, all nullable). Past due is worked out,
  never stored. `PATCH /api/deliveries/<id>` takes `paymentPriority` and `dueDate` (logged in the
  bill history); `GET /api/payments` (office/admin) is the sorted queue, reading the sheet's Status
  at most once a minute (`payment_queue.py`; `?refresh=1` forces it).
- **Sheet:** optional headings Priority, Due Date, Days Left, Urgency are written on approval and
  when priority/due date/bill date change (Days Left and Urgency are formulas). A sheet failure
  doesn't undo the save.
- **Screens:** web `Payments.tsx` + `PayingCard.tsx` (bill's Payment tab), native twins
  `PaymentsQueue.tsx` + `PayingCard.tsx`. The native list's priority picker isn't coloured like the web.
- **Verified:** 218 backend tests (16 new), web lint/build, native tsc/lint. Web preview and emulator
  with 9 local test bills: sort order, all four tabs, priority change saved and re-sorted, due date
  "Use default", opening a bill lands on its Payment tab, back. Test bills deleted (no photos).
- **Later the same day (ac8b8a4, b12b991):** when the Priority / Due Date / Days Left / Urgency
  headings are added to a connected sheet, the next read fills them in for every bill already
  there and restyles the sheet (row colours across the new columns, headings copy Pay ID's style);
  a failed write is retried on the next read. Checked on the live demo register: PAY-0001 -35 /
  PAY-0002 -21 "Past due", navy headings, yellow rows to column T. To re-trigger it, clear one of
  those headings, open Payments, then type it back.
- **Phone app 2.5.2** (code 107) built here with the Payments screens.
- **Not checked:** Paid read back from the real sheet (fakes only).

### 2026-11-03 — Expired login; phone app 2.5.0/2.5.1 built (new laptop)

- **Expired login.** Logins last 7 days (`JWT_EXPIRES_HOURS`). After that every request got 401
  "Invalid or expired token", but neither app logged out: Home showed the user's name with the
  error. Now `api.ts` (web and native) tells the session on a 401 for a request sent with a token
  (not the login form), the session logs out, and the login screen says the login expired. The
  offline queue no longer drops a bill on 401 (it used to delete every waiting bill when the login
  had expired) and doesn't try to send while logged out.
- **Phone app** 2.5.0 (code 105) and 2.5.1 (code 106) built here; the signing key is now also at
  `C:\Users\Vedx6\SiteVerify-android-signing` on this laptop. 2.5.1 checked: signature
  `b0811a73…ffea17c`, arm64, live API. Not installed on a real phone yet.
- **Verified (full pass before committing):** 202 backend tests, web lint/build, native tsc/lint.
  Web: supervisor 1→2-page bill read in full and sent, page viewer, Android back (viewer, project,
  Add bill tab flow), 2-page bill saved offline → expired login → login screen, bill kept → log in
  → sent once; office review, viewer, confirm match → back to the list, gallery, alerts; admin
  dashboard, bills (badges, viewer), review, users, projects. Native on the emulator: expired login
  → login screen (twice, incl. a real 7-day-old login), 2-page bill read and sent from the Add bill
  tab, viewer, back. Test bills and the test photos in the live bucket were deleted.

### 2026-10-29 — Multi-page bills; Android back navigation (new laptop)

- **Multi-page bills.** Backend: page 1 stays in `deliveries.photo_filename` (thumbnails, Drive,
  payment sheet unchanged), pages 2+ in the new `more_photo_filenames` JSON column; the API adds
  `photoUrls`. `POST …/deliveries` and `POST /api/ocr/bill` take one `photo` part per page, in
  order (one part = as before; max 10). Reading: all pages in one Vision request (batched under
  its 10 MB limit), each page parsed on its own, then combined by `ocr.parse_pages` (header from the
  first page that has it, rows in page order, labelled totals from the last page that prints them,
  else worked out from all pages and marked check). Pages that fail come back as `failedPages`.
  `ocr_scans.pages` counts pages read, and the 990-a-month limit counts pages. Drive saves extra
  pages next to the bill as `…-p2`, `…-p3`. Web and native: page strip on the bill form (Add page:
  camera or gallery, numbered, ×), re-read 1.2 s after a change keeping what was typed; the offline
  queue stores the extra pages (web IndexedDB `morePages`; native files + `details` JSON, no schema
  change); photo viewers page through ("Page 2 of 3"); "N pages" on thumbnails.
- **Android back.** Web (browser app / TWA): back arrows were links that pushed a new screen, so
  Android back went into the screen just left; now `useGoBack` (history back, or replace the fixed
  parent when opened directly). Photo viewer closes on back (its own history entry). The bill form
  replaces the Add a bill sheet and the confirmation replaces the form, so back never reopens a sent
  form. Native: "Back to project" after a bill started from the Add bill tab put the project on top
  of the sheet (dismissTo can't find it); now the bill's screens are dismissed first. Same on web
  (`fromProject` state).
- **Verified:** 202 backend tests (17 new in `test_bill_pages.py`), web lint/build, native tsc/lint.
  Real Vision reads of 1-, 2- and 3-page test bills in both apps (every value checked), page removal,
  a failed page, offline queue → sent once, office review. Android back and gesture on the emulator
  in Chrome and the native app. Test bills, readings and the 11 test photos in the live bucket were
  deleted. Not tested: real phone/camera, real Drive upload, live Postgres.
- **Gotcha (new laptop):** this laptop's `backend/.env` has the S3 keys, so local test photos go to
  the **live** bucket; delete them after testing.

### 2026-10-27 — New laptop; Vision billing fixed; monthly reading limit; worked-out total

- **New laptop set up** (`C:\Users\Vedx6\OneDrive\Desktop\SiteVerify`): Python 3.13 venv (3.14 not
  installed; all tests pass on 3.13), Node 22, Android SDK installed from the command line, emulator
  `SiteVerify_API35`, native dev build made in `C:\sv\native-app` (outside OneDrive). No signing key
  on this laptop, so no release APK here. The **Salad** app (`Salad.Bowl.Service`) holds
  `127.0.0.1:5000` on this laptop: quit it before running the backend, or the web app and emulator
  reach Salad instead of the API.
- **Vision billing:** live reading returned 502; Google said `BILLING_DISABLED`. Billing account
  (Sustaniq Civilcon LLP, organisation verified 23 Oct) had no India tax info and its UPI QR payment
  method needed authorisation. User added the GSTIN (accepted) and authorised UPI AutoPay (₹15,000 is
  only the mandate's ceiling; nothing is charged within the free 1,000). Vision answers again.
- **Monthly limit** (`routes/ocr.py`, `config.py`): readings stop at `OCR_MONTHLY_LIMIT` (990)
  kept readings per month; `/api/ocr/status` then says off and `/api/ocr/bill` answers 503, so both
  apps fall back to typing (no app change). 3 tests.
- **Worked-out total** (`ocr.py` `_amounts`): a bill with a taxable amount but no total read now
  gets total = taxable + GST read (GST may be none), always marked "check". 3 tests.
- **Verified:** 185 backend tests; web lint/build. On the local web app and the native dev build:
  limit 0 → empty form to type in; normal limit → test bill read in full, total 2000 · CHECK. Test
  readings and the test photo deleted; no bills sent.
- `PROGRESS.md` used to say the ₹500 budget had a spend cap: it is alerts only (corrected above).

### 2026-10-17 (late night) — Bill reading: crash on long bills, extra total row (home)

- **Crash (fcb0a8d):** the user's 17-item electrical bill gave a 500 on the live reader (fine
  locally). Its item summary was 455 characters for a 300-character column; Postgres refuses that,
  SQLite doesn't. Reading, sending (vendor, PO, the single-item fallback), editing (vendor, item, PO)
  and alerts (title, body, link) now cut text to the column size. Checked on a throwaway Postgres
  before and after the fix; 3 tests (`test_text_limits.py`). Live then read the bill (200).
- **Extra row (06b5307):** on that curved photo the "TOTAL OF AMOUNT" figure lined up with the last
  item's name and became an empty 18th item. A no-quantity line whose amount is what the rows above
  add up to is now the total, not a row (`_goods_table`); test in `test_ocr_layouts.py` (fails on
  the old code). Live now reads it fully: vendor, SSVE/0594, 12/06/2026, 17 items adding up to
  ₹58,295, SGST/CGST ₹5,246.55, total ₹68,788.10. The two older samples read the same as before.
- **AI for bill reading:** offered (Gemini free / paid, Claude); the user chose to stay with rules.
- **Verified:** 179 backend tests; CI green for both; live checked after each deploy. The live
  checks left a few unattached readings in `ocr_scans` (no bills).

### 2026-10-17 (late night) — Full test, live and local; native 2.4.0 built (home)

- **Live site** (demo roles): all supervisor screens (home, my bills, alerts, profile, project,
  add bill) and office screens (home, projects, review queue, alerts, profile, gallery, a bill's
  review) load with no errors. One earlier alerts-count CORS error was a blip during the deploy
  (checked 5 times after: fine). Live bill reading: Sample 1 and 2 read exactly as printed (left 2
  unattached readings in the live `ocr_scans`, no bills).
- **Full bill flow, local** (no test bills on live): web (supervisor sends Sample 1 from the
  gallery, read and filled in → office fills PO + ordered qty → Confirm match → Matched; history
  sent/edited; alerts bill_new/bill_matched) and the same in the phone app on the emulator. Both
  test bills and photos deleted.
- **Native 2.4.0** (code 104): built, arm64, 50 MB, SiteVerify key (SHA-256 checked), live API.

### 2026-10-17 (night) — "Failed to fetch" retries; HEIC conversion removed (home)

- **User report:** Home showed "Failed to fetch" on the live site, and a bill from the gallery
  waited and then said "This photo can't be shown on this phone". Live checks: the live site
  loaded fine (so the phone couldn't reach the server at that moment); the live converter worked
  (12 MP HEIC in 6 s, 50 MP in 14 s) with correct CORS. Probable cause: a very large gallery photo
  being too much for the free (512 MB) server. Render's logs weren't checked.
- **Pushed 5025236:** both apps' data loading retries by itself after a network failure or
  502/503/504 (3 s, 6 s, 12 s… up to 30 s; web also when back online); a HEIC decoder on the
  phone (heic-to) as a fallback; a 64 MP limit on server conversion. CI green, live website had it.
- **Then, at the user's request ("no HEICs at all, as before"):** all photo conversion removed:
  `photos.py`, `routes/photos.py` (`/api/photos/jpeg`), `pillow-heif`, `heic-to`, their tests,
  and the preview/upload/OCR changes, restored to their state before 7b77613. The office's
  bill-reading fixes (4a15471) and the retry above are kept.
- **Verified:** 175 backend tests (the 12 photo tests went with the code), web lint/tsc/build
  (precache back to 550 KB), native tsc/lint. Retry: web Home recovered 4 s after the server came
  back; native (emulator) 17 s. Gallery JPEG on the local web app: preview shown, read correctly,
  sent and saved with its photo; that test bill and photo were then deleted.

### 2026-10-17 (evening) — Home PC: office changes pulled and checked (home)

- **Pulled** the office's six commits (bill reading on real bills, HEIC gallery photos, the live
  database on Supabase, docs). Installed the new Python library (`pillow-heif`); no migrations.
- **Checks:** 185 backend tests, web lint and build, native tsc and lint all pass. GitHub CI green
  for 7b77613 and 4a15471. The live site runs them (the website bundle calls `/api/photos/jpeg`;
  the API answers it with 401, not 404).
- **Bill reading in the running apps** (local backend, Google Vision): web, picking a photo as from
  the gallery: Sample 2 (Buildingshop.in, IN-716, 04/08/2025, PO 2025/1, 1 item, ₹1,750.94 + IGST
  ₹315.18 = ₹2,066.12) and Sample 1 (ABS NAVDEEP CONCRETE, MRL/26-27/158, 31/08/2026, 3 items,
  CGST/SGST ₹54,263.13 each, total ₹7,11,450; PO blank as on the bill) are both right. Phone app
  (emulator, dev build, supervisor, photo from the system gallery): Sample 1 the same.
- **Phone app:** no native changes since 2.3.0 (it re-saves photos as JPEG on the phone, and the
  server converts HEIC anyway), so `SiteVerify-Beta-2.3.0.apk` still matches `main`.
- **Cleaned up:** no bills sent; the 3 unattached bill readings deleted from the local database; the
  sample photo removed from the emulator.

### 2026-10-17 — Bill reading: vendor, bill no., date, items and amounts on real bills (office)

- The user's three real bills (a labour payment bill, an electrical tax invoice, a Tally e-invoice)
  were read once with Vision and the readings kept locally (office scratch folder, not in git: they
  hold vendors' phone numbers and GSTINs). Parser fixes in `ocr.py`:
  - Vendor: taglines ("(We supply …)", "Dealers in …", "All types of …") never; more trade words
    (ELECTRICAL, SANITARY, TILES, …); sideways margin text skipped; "M/s." is dropped from a name
    and no longer marks the buyer (it starts the seller's own name on e-invoices); "Labour
    Contractor: X" / "Party Name: X" give X.
  - Bill no. / date: the value straight under its label even several lines down a boxed header,
    and only the words under the label ("12-Aug-26" after the e-way bill number).
  - Goods table: the heading row ends where the first quantity starts (a first row close under the
    headings was lost); names start at their column's left edge, after the Sr. No. (names were cut
    at a centred heading and leading numbers like "32 Amp" dropped); each row's tilt from its serial
    number to its quantity (photos taken at an angle); the heading tilt measured along one heading
    line (stacked headings gave a false tilt and shifted amounts); charge lines with an amount but
    no quantity ("Transport Charges") are rows of their own; tables read to their last row (stopped
    at 40 heading heights before; now at Total or a gap of 10 heights); Round Off / Discount / tax
    lines never join an item.
  - Amounts: "9% SGST Tax" recognised; GST lines and the table total use the foot of the table's
    tilt; an unlabelled grand total under the GST lines is taken only if it equals taxable + GST
    (also when the decimal point was read as a space, "68788 10").
- Result on the three bills: labour → vendor Arvind Fitter, bill no., date, total; electrical →
  everything right (vendor, SSVE/0594, 12/06/2026, all 17 items, ₹58,295 + 2 × ₹5,246.55 =
  ₹68,788.10); e-invoice → vendor, bill no., date, all 27 rows (incl. 3 transport lines), rows add
  up to the printed subtotal ₹1,21,620. Still read as printed/seen: "SIDHI" (a binder ring hides a
  letter), "J**O" read as "JO", "9 3 X10" merged by Vision.
- `tests/test_ocr_layouts.py`: 11 tests rebuilding each layout with made-up names and numbers.
  185 backend tests pass.

### 2026-10-17 — Bill photos from the gallery in HEIC: black preview, no reading (office)

- Reported by the user from a phone (browser-based app): "Choose from gallery" showed a black box
  with "The bill you photographed" and the bill wasn't read; "Take a photo" worked.
- Reproduced on the emulator (Android 15, Chrome 124, the system photo picker) against the local
  backend: JPEG bills from the gallery (also a 48-megapixel one) worked; the same bill as **HEIC**
  gave exactly the user's screen. Chrome can't decode HEIC, so `compressImage` passed it on as it
  was; Google Vision doesn't take HEIC (the server also timed out sending the full-size file).
- Fix:
  - `backend/siteverify/photos.py`: recognises JPEG/PNG/WebP/GIF from the first bytes (ordinary
    photos are never decoded); anything else is opened with Pillow + `pillow-heif` (loaded only on
    first use), shrunk to 2000 px first, turned upright, saved as JPEG 80. One conversion at a time
    per process. Measured on a 12-megapixel HEIC: ~0.7 s, ~90 MB extra memory briefly (down from
    ~135 MB by shrinking before turning upright).
  - `POST /api/photos/jpeg` (new, `routes/photos.py`): the phone sends a photo it can't open and gets
    a JPEG back. `/api/ocr/bill` reads a JPEG of a HEIC. Sending a bill stores a HEIC as `.jpg`; if
    it can't be converted the original is kept, so a bill is never lost over its photo.
  - Web: `compressImage` asks the server for the JPEG when the browser can't open a photo; the bill
    details preview switches to it, and with no signal shows "This photo can't be shown on this
    phone, but it will be sent with the bill." instead of a black box.
  - `requirements.txt`: `Pillow==13.0.0`, `pillow-heif==1.8.1`.
- Native app: no change needed. Android decodes HEIC itself (preview and its JPEG shrinking work),
  and the server converts whatever arrives. Not re-tested on the native app this session.
- Checked: 10 new tests (174 pass); frontend lint + build; in the browser pane and on the emulator's
  real gallery: HEIC bill → preview after ~2 s, read after ~4 s (16 items); JPEG bills unchanged;
  offline HEIC → the message; a HEIC bill sent locally (S3 blanked) was stored as JPEG. All local
  test bills, readings and photos deleted afterwards.
- Chrome on the office emulator: first-run screen passed ("Use without an account", user's OK) and
  its three ad-privacy settings turned off. The emulator gallery has test bills in
  `/sdcard/Pictures/bill_*` (3 JPEG, 1 HEIC, 1 48-MP JPEG) for future gallery tests.

### 2026-10-16 — Live database moved from Render Postgres to Supabase (office)

- Why: Render's free Postgres (`vsitebill-db`, PostgreSQL 18, ~67 MB) expires 2026-10-19. The user
  chose the free route. The existing Supabase project is in Sydney, too far from the Render API in
  Singapore, so the user created a second free project, **VsiteBilll-DB**, in Singapore (Data API
  and automatic RLS off, no GitHub link; PostgreSQL 17).
- The user put both connection URLs in the office `backend/.env` (`OLD_DATABASE_URL`,
  `NEW_DATABASE_URL`); Claude never saw the passwords. `psycopg2-binary` was installed into the
  office venv only (production already installs it in its build command).
- Tables created on Supabase with the app's own migrations (`flask db upgrade`, up to
  9e1dcf0e6229, same as Render). No demo seeding happened.
- Rows copied with a one-off script (read-only on Render, one transaction on Supabase, refuses to
  run into non-empty tables, moves every id sequence past the copied ids), run by the user:
  13 tables, e.g. 10 bills, 23 items, 13 OCR scans, 11 change-history rows, 2 payment approvals,
  3 users, 1 Drive account, 1 payment sheet. Every table matched (count + md5 of all rows).
- The user set Render `vsitebill-api` → `DATABASE_URL` to the Supabase session pooler URL; deploy
  live 3:17 PM. Checked: demo accountant login, dashboard (10 bills: 2 pending, 1 flagged, 7
  matched), a bill with its photo, 12 items and Drive link; Supabase shows the app's queries and
  9 client connections, Render's database 0; a second compare after the switch was still
  identical (nothing written to Render in between).
- Docs: `render.yaml` (DATABASE_URL no longer linked to `vsitebill-db`; the database block
  removed), `docs/PROJECT_OVERVIEW.md`, `README.md`.
- **Full live check after the move.** Supervisor (demo button): home, My bills, project page,
  alerts, profile. Accountant (demo button, 1.5 s login when awake): dashboard, review queue, bill
  review with an old full-size photo, Payment tab (PAY-0002, row 5, ₹54,922.00), projects with Drive
  links, alerts. Admin (the user logged in): Overview (Drive + payment sheet connected), Users,
  Projects, Bills, Profile. Render log: no database errors; the only error is open item 13.
- **Full bill flow on the live site, then removed.** At the user's request: the demo supervisor
  sent a "TEST Vendor DeleteMe" bill with a generated photo (OCR filled vendor, bill no., date, PO,
  qty 15, total ₹4,500); it saved as bill 11 (sequences fine) with its item, OCR scan, history and
  the office alert; the demo accountant matched it (supervisor got "Bill matched"). Not approved for
  payment and not saved to Drive. Then deleted by id after re-checking each row (2 alerts, 1 OCR
  scan, 2 history rows, 1 item, the bill) and the photo from storage; a compare with the untouched
  Render copy was identical again. Used 1 Vision read.
- Also: a doc "SiteVerify hosting, costs and free limits" (claude.ai artifact) summarising the move,
  every service's free limits, usage and paid options.

### 2026-10-16 — Office PC synced with home; web app and emulator checked (office)

- `git pull` (15 commits), `pip install -r requirements.txt` (+ dev), `flask db upgrade` to
  9e1dcf0e6229, `npm install` in `frontend/` and `native-app/`. npm on this PC rewrites some
  `"peer": true` flags in both lock files; those edits were reverted (no package versions differ).
- `backend/.env` (office): added `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `GOOGLE_VISION_API_KEY`. They were pasted into chat, so rotating them (Next, item 2) now covers
  these copies too.
- Verified: backend pytest all pass; frontend lint (warnings only) and build; native
  `npx tsc --noEmit` and `npx expo lint` clean. tsc first failed with TS2820 on the review route
  because `native-app/.expo/types/router.d.ts` was stale; starting Expo once regenerates it.
- Web app at phone size (local backend, S3 blanked): accountant dashboard, review screen Bill /
  Payment tabs, Payment tab says the sheet isn't connected (correct locally). OCR endpoint answers
  with the Vision key.
- Native: debug build for x86_64 (`--max-workers=2`, ~10 min on 7.8 GB RAM), installed on
  `SiteVerify_Pixel`; the dev client opens with
  `adb shell am start -a android.intent.action.VIEW -d "siteverify://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081"`.
  Admin overview, Bills list, review screen Bill and Payment tabs all match the web app.
- Test bill (delivery 1) and its items, history, OCR scan, notifications and photo were deleted;
  0 bills locally. Two older photos from 2026-09-19 remain in the office `backend/uploads/`
  (not from this session; not referenced by any bill).
- Local only: the office database's stored Drive connection lacks the newer Drive/Sheets
  permissions (backend logs a 403 on `/drives`, admin overview says "Reconnect Google"). The live
  site is unaffected.
- Not done: signed phone APK (no signing key on this PC).

### 2026-10-13 (evening) — Bill / Payment tabs; approving made safe against repeats (home)

- **Found on the live sheet:** one bill added twice, both rows PAY-0001. Most likely the first try
  wrote its row and then failed before the approval was saved (so the Pay ID count didn't move),
  and the retry wrote it again. The exact error wasn't seen (Render's logs weren't open).
- **Fixed** (`routes/payments.py`, `payment_sheet.py`): the Pay ID is past the highest one already
  in the sheet (`next_pay_number`), so none is ever used twice; if saving fails after the row is
  written, the app's cells in that row are blanked again (`clear_row`); approvals take the sheet's
  row lock with `populate_existing` and check again for an approval once they hold it; the bill is
  locked `FOR NO KEY UPDATE` so a second tap waits and gets 409 (plain `FOR UPDATE` deadlocked
  against the approval's foreign-key check: found on Postgres); the approval is flushed before the
  sheet is written. Both apps also ignore a second tap on "Add to payment sheet".
- **Review screen tabs** (web `ReviewDelivery` + native twin): a **Bill | Payment** switch pinned
  under the header (`PageTabs` in `ui.tsx`, passed as `ScreenHeader` children). Bill: photo,
  quantity check, details, items, amounts, note, history, with Flag / Match. Payment: the approval
  form straight away (Cancel → Bill), the approved card with a green dot on the tab, or "only a
  matched bill…" for other bills.
- **Verified:** 164 backend tests (4 new: second tap, Pay ID never reused, Pay ID already in the
  sheet, failure after the write; each fails on the old code). The same cases on a throwaway
  Postgres with a slow fake sheet, three clean runs. Web lint (same 29 old warnings) and build;
  native tsc and lint. Tabs, form, Cancel, the approved and not-matched states and a double tap
  (one request) checked in the browser and on the emulator against the local backend with two
  TEST bills and a placeholder Google connection, all deleted afterwards. Native 2.3.0 (code 103).
- **Shipped:** pushed to `main` (983d730); CI green; the live website has the tabs (checked in the
  browser with the Office / Accountant demo role: tabs, approved card, green dot). The live bill
  MRL/26-27/158 is recorded as PAY-0001 in row 5; its leftover duplicate row 4 was then deleted
  from the sheet (at the user's request), so its row is now row 4. APK 2.3.0 built: arm64, 50 MB, SiteVerify key
  (SHA-256 checked), live API, `native-app/SiteVerify-Beta-2.3.0.apk` (home machine).
- **Release build gotchas** (now in `native-app/README.md`): `robocopy /MIR` deletes
  `android\local.properties`, so set `ANDROID_HOME`; quote Gradle's `-P…` options in PowerShell or
  `-Pkotlin.compiler…` is split at the dot.

### 2026-10-13 — Payment sheet (Google Sheets) for approved bills (home)

- **What:** on a matched bill the office (or an admin) presses **Approve for payment**: category
  (Material, Labour, Transport, Equipment hire, Services, Other), bank details (remembered per
  vendor), amount on hold / advance / TDS (numbers only), payable worked out live. It adds one row
  to the payment sheet: Pay ID (PAY-0001…, carrying on from the sheet), date, site, category,
  payee, bank details, amounts, Payable Amount and ⚠ Duplicate Check as sheet formulas, PDF Ref =
  bill no., View Invoices = link to the bill photo in Drive (saved there first if needed). Status
  and Pay Receipts are never written. Once per bill; recorded in the bill's History ("payment").
- **The sheet** is found by its headings (title rows above, any column order). Connecting it
  (Admin → Payment sheet) also sets rows to colour by Status: yellow new, brown Pending, orange On
  hold, green Paid + receipt, grey Rejected, red receipt cell for Paid without a receipt; a Status
  dropdown; frozen headings; a colour-key note. Re-connecting replaces only the app's own rules.
- **Code:** `backend/siteverify/payment_sheet.py`, `routes/payments.py`; tables `payment_sheet`,
  `payment_approvals`, `vendor_bank_details`, column `google_drive_account.scopes` (migration
  9e1dcf0e6229, rehearsed on a throwaway Postgres). The Google connection now asks for the
  spreadsheets scope and records what was granted; older connections need reconnecting. Web:
  `PaymentCard`, `PaymentSheetAdmin`; native twins of both.
- **Fixed:** connecting Google failed when the server clock was a few seconds behind Google's
  ("Token used too early"); the ID token check now allows 30 s.
- **Verified:** 160 backend tests (23 for the sheet, with a fake sheet); web lint/build; native
  tsc/lint; native screens on the emulator. End-to-end on the home PC with the real account
  (vijay@sustaniq.in) and the real sheet: connect, approve a TEST bill, row 4 correct incl.
  formulas and a working photo link, colours checked for each status. Then the test row was
  cleared, the test photo moved to Drive's trash, local test data deleted, and the home PC's
  Google connection removed (the live one untouched). `backend/.env` at home now has the Google
  client id/secret for local testing.
- **Shipped:** pushed to `main` (854d44f); CI green; Render deployed both services by itself
  (checked: the live website has the payment card, the live API answers `/api/payment-sheet`).
  Native **2.2.0** (code 102) release APK built, arm64 only, 50 MB, signed with the SiteVerify key
  (SHA-256 checked), uses the live API: `native-app/SiteVerify-Beta-2.2.0.apk` (home machine).

### 2026-10-11 — Native app merged; release APK 2.1.0 (home)

- Merged the native twin into `main` (fast-forward; only `native-app/` changed, so no Render
  deploy). Version 2.1.0, versionCode 101 (`app.config.ts`).
- Release APK (beta variant) built from `C:\sv\native-app` as in the README: 10.5 min, 94 MB,
  signed with the SiteVerify key (SHA-256 `b0811a73…ffea17c`), live API only (checked: the bundle
  has the live address and not the emulator's `10.0.2.2`). Started on the emulator to the Welcome
  screen without a crash (no login: it uses the live server). Saved as
  `native-app/SiteVerify-Beta-2.1.0.apk`.
- The emulator now has the 2.1.0 release build installed; the debug build (for Metro) was
  replaced. Reinstall the debug APK from `C:\sv\native-app\android\app\build\outputs\apk\debug`
  (or `npx expo run:android`) before testing against the local backend again.
- The branch `ocr-bill-reading` is fully merged and can be deleted.
- At the user's request, rebuilt for modern phones only (`-PreactNativeArchitectures=arm64-v8a`):
  50 MB instead of 94 MB. Same 25 ARM libraries and same app code as the all-chips APK
  (checksums match). It can't be run on the x86_64 emulator (ARM translation makes React Native
  crash; the all-chips APK forced to ARM crashes the same way), so it's unchecked on a device
  until a real phone. The all-chips APK is kept as `SiteVerify-Beta-2.1.0-all-chips.apk`. The
  emulator has the debug build installed again.

### 2026-10-10 (later) — Pushed to `main`; native app twin (home)

- Web: the two tested commits plus the log went to `main` (fast-forward). CI passed, but Render
  didn't auto-deploy; deployed by hand from the dashboard at the user's request (18:22 UTC).
  Checked afterwards: the live API answers the new endpoints, the live website has the new form.
- Native app (`native-app/`, branch `ocr-bill-reading`): the same Bill / Items / Amounts form,
  filled in from the photo, with the camera / CHECK / EDITED marks and number-only boxes; the
  office review screen with the same sections and the History; admins open a bill from Bills
  (`src/app/admin/projects/[projectId]/review/[deliveryId].tsx` re-uses the office screen).
  `src/lib/bill.ts` is a copy of the web's; `src/components/BillParts.tsx` and
  `BillHistory.tsx` are the native twins. Bill date opens Android's own date picker (new native
  module `@react-native-community/datetimepicker` 9.1.0). The SQLite queue got a `details`
  column (added in place, so bills already waiting on a phone are kept).
- Verified on the emulator against the local backend, with Sample 1 from the gallery: read
  correctly; "35x" became 35 with "Numbers only" and EDITED marks; office saw the EDITED marks
  and History, added a note and flagged; admin opened the bill from Bills and saw both entries;
  offline bill (airplane mode) with two items and a bill no. queued and sent itself on
  reconnect. Test bills, readings, alerts, history, photos and the emulator's copy of the sample
  deleted. `tsc` and `expo lint` clean.
- Built with a debug APK for the emulator only (`C:\sv\native-app`, x86_64, 19 min). The
  emulator's old beta app had to be uninstalled (release-signed). On the home PC (7 GB) the
  emulator ran out of memory during the first 3-minute Metro bundle; it recovered. Don't hide
  the keyboard with adb Back/Esc while testing a form: it can navigate away (tap empty space).
- Not done: release APK for phones; merging the native work into `main`.

### 2026-10-10 — OCR, bills with many items, change history (home)

- **Reading bills (OCR):** `backend/siteverify/ocr.py` sends the photo to Google Cloud Vision
  (`GOOGLE_VISION_API_KEY`) and parses: vendor ("Sold By", the big name at the top, or the
  "For …" signature), bill no., bill date, PO number (a printed "PO No." box wins over a
  seller's "Order No."; an empty PO box means none), the goods table found by its column
  headings (stacked two-line headings too), and taxable amount / CGST / SGST / IGST / total.
  Each value has a confidence; amounts that add up are trusted. `POST /api/ocr/bill`; every
  reading is kept in `ocr_scans` for training a model later. Tested against two real bills
  (kept in `Bill-Samples/`, git-ignored; never commit them, the repo is public): every value
  read matched the bill.
- **Bills have items now:** `delivery_items` (description, quantity, unit, rate, amount; any
  number per bill) and new bill columns: invoice no., bill date, taxable amount, CGST, SGST, IGST,
  total. Existing bills became one item each (migration `e4a27323ee0e`). `item`/`delivered` are
  now the items' summary. `backend/siteverify/bills.py` checks and stores them.
- **Web form:** Bill / Items / Amounts sections, filled in from the photo; a camera mark = read
  clearly, CHECK = unclear on the photo, EDITED = changed from what the photo read (changing it
  back removes it). Items can be added and removed. The amounts show whether taxable + GST =
  total. The offline queue carries everything.
- **Change history (security):** `bill_changes` (migration `f42778264e05`), only ever added to.
  Sending records what the supervisor changed from the photo reading; every office/admin save
  records each value from → to, including status and note. `GET /api/deliveries/<id>/changes`
  (office and admin only). The review screen marks edited values EDITED and lists the History
  (who, role, when, each change). Admins can now open any bill from their Bills list (same
  screen, `/admin/projects/<id>/review/<bill>`).
- **Numbers only:** amount, quantity, rate and ordered-qty boxes drop anything but digits and one
  decimal point as it's typed or pasted, with "Numbers only" under the box. The server refuses
  anything else too ("1e5", "12abc", "₹10", "nan"); grouping commas are fine.
- Verified in the browser preview (local backend, real Vision key in `backend/.env`): both
  sample bills read, sent, edited by the office, flagged; history seen as office and as admin;
  the offline queue sends items and amounts. All test bills, readings, alerts, history rows and
  photos deleted afterwards. 137 backend tests pass; frontend lint and build clean.
- Before going live, rehearsed the upgrade on a throwaway local Postgres 17 (psycopg2, as on
  Render): old bills became one item row each; sending, office edits and the history all worked.
  Then pushed to `main` at the user's go-ahead.
- Not done: the native app twin (in progress on the branch); the Render key (see "Where we left off").

### 2026-10-09 — Native app set up on the office PC; full side-by-side check (office)

- No code changed. Installed the native-app tooling on the office PC (see "Office machine native
  setup" above) and built the dev app for the emulator only (x86_64), connected to the local backend.
- Compared every screen of all three roles, native app on the emulator vs the web app (Vite dev
  server at phone size, and the live site for the supervisor): Home, My bills, project page, Add
  bill sheet, Alerts, Profile; accountant Home, Projects, Review queue, bill review; admin
  Overview, Users, Projects, Bills, Profile. All match, apart from the items in open item 12 and
  the deliberate "Version 2.0.0" on Profile.
- Used 4 local test bills (Matched, Flagged, Pending, over-delivered) with photos on local disk
  (S3 blanked for that run), then deleted the bills, their 7 alerts and the 4 photos. The local
  database has 0 bills again. Two older orphan files in the office `backend/uploads/` predate this
  session and were left alone.
- Agreed next: OCR (see "Where we left off").

### 2026-10-07/09 — Native app merged into `main`; iPhone options (home)

- At the user's request, `native-app` was fast-forwarded into `main` (`e4a2c9b`, docs `616af02`).
  Checked first: nothing in `frontend/`, `backend/` or `android/` changed (only `native-app/` and
  docs), 87 backend tests pass, frontend lint and build pass, and the GitHub CI run on `main`
  passed. The live site and the browser-based app are unaffected; Render didn't redeploy.
- The user asked about iPhones: the APK is Android-only. Options written up as open item 11.
- Session ended here; the user continues on the office machine.

### 2026-10-06/07 — Native mobile app (React Native + Expo), branch `native-app` (home)

The user asked for a real native app instead of the browser-based APK, with the UI exactly like
the web app, on a separate branch and in its own folder. Built with React Native 0.86 + Expo SDK
57 (TypeScript, Expo Router), the stack big companies use for cross-platform apps. Everything is
in `native-app/` (see its README); the backend and website are untouched.

- **Variants:** "SiteVerify Beta" (`in.sustaniq.siteverify.beta`, the default) installs next to
  the current app for side-by-side testing; `APP_VARIANT=production` gives `in.sustaniq.siteverify`
  with versionCode 100, which will install over the current app (same signing key).
- **All screens built**, each mirroring its web file: welcome, login, forgot password; supervisor
  home, my bills, add bill, project page, upload sheet, bill details, sent/saved; accountant home,
  projects, review queue, gallery, bill review; admin overview (Drive, counts, password resets),
  users, projects, bills; alerts and profile for every role; the animated opening splash (same
  timing and server wake-up as the web).
- **Native features:** the phone's own camera and photo picker, photo shrinking before upload,
  offline queue in SQLite with automatic sending (on start, on reconnect, when the app comes back,
  every 20 s), pinch/double-tap zoom on photos, pull to refresh, native screen transitions, Android
  back button through screens and tabs, frosted glass blur (Android 12+).
- **Checked side by side** with the web app (Chrome at 411 px vs the emulator, 411 dp wide),
  measuring element positions: every screen within 1–2 dp. Fixes made while checking:
  - Uploads never reached the server: Expo's `fetch` silently failed on the photo part, so every
    bill sat in the offline queue. Fixed (`billForm`), then checked online and offline.
  - Form fields lost their padding when the focus or "missing" outline appeared (an Android quirk),
    so the frame and outline moved to a wrapper view.
  - Web `ring` styles drawn as outside outlines; rings the web never actually shows (next to a
    shadow or glass) left out.
  - Exact web line heights for `text-sm`/`text-xs` texts; the admin forms' compact field style;
    two-row note boxes; Cancel/Save sizing; project card width; welcome picture size; login and
    header positions; skyline opacity; photo viewer layout.
  - Frosted glass with real blur (`expo-blur`) on the bottom bar, inner headers, the form action
    bars (the form now scrolls under them, as on the web), project header pills and counts, photo
    pills and the dimmed overlay behind "Add a bill". Its default noise texture is patched off
    (`patches/`), and the radius corrected for the library's 4× scale; compared with the web at
    the same scale.
  - Option sheets (role, Shared Drive) made solid; network errors show the web's "Failed to fetch"
    instead of a Java exception; admin forms focus an empty required field like the web's
    `required` instead of dimming the button.
- **Flows verified on the emulator** against the local backend (photo bucket switched off): camera
  → details → send (online, and in airplane mode → "Saved on this phone" → sent by itself 6 s
  after reconnecting); accountant match, flag with note, alerts open the bill and mark it read;
  supervisor gets matched/flagged alerts; forgot password → admin sets a new password; admin
  creates a user (role picker), edits a project; login error message. The database backup was
  restored and the test photos deleted afterwards (3 users, 3 projects, 0 bills).
- **Found, not changed (same on the website):** offline, the app can't load screens it hasn't
  loaded yet (open item 10).
- **Release APK built (2026-10-07):** `native-app/SiteVerify-Beta-2.0.0.apk` (git-ignored, 94 MB,
  version 2.0.0 / code 100), signed with the existing key: `plugins/withReleaseSigning.js` reads it
  from Gradle properties at build time, never from git. The signature matches the current app's
  (same SHA-256). Two failed attempts first: inside the OneDrive folder the C++ step fails
  ("build.ninja still dirty"), and with default settings the 7 GB PC runs out of memory. Building
  from a copy at `C:\sv\native-app` with 2 workers works (recipe in the README, ~20 min).
- **Release APK checked on the emulator:** installs, opens with no crash; a screen recording of a
  cold start shows native splash → the animated intro → Welcome. Not logged in (it uses the live
  server, so no test data was created there).
- Merged into `main` on 2026-10-07 (fast-forward, at the user's request, after the checks above).
  Before pushing: 87 backend tests pass, frontend lint and build pass, and nothing in `frontend/`,
  `backend/` or `android/` changed, so the live site and Render are unaffected (each Render service
  only redeploys when its own folder changes).

### 2026-10-05 — New app icon and animated opening splash; Android app v1.0.1 (home)

- **Logo:** the user picked "Minimal document" out of three directions: a white document with a
  folded corner, a navy header line and a bold green check, on a navy tile whose glow fades to
  exactly `#1A3C5E` at the edges. Master SVGs are in `frontend/brand/` (`icon.svg` rounded,
  `icon-maskable.svg` full-bleed). `npm run icons` (sharp, dev dependency) regenerates
  `pwa-192/512.png`, `pwa-maskable-512.png`, `apple-touch-icon.png` (zoomed for iOS),
  `favicon.svg`, and plain-navy iPhone launch images (`public/splash/`, kept out of the offline
  cache). The login header uses the new logo.
- **Opening splash** (`frontend/index.html` + `src/lib/splash.ts`), once per session:
  - The first frame is plain HTML/CSS and identical to the Android native splash (`pwa-512.png` at
    300 px on navy), so the native-to-web handover shows no change of picture. (The web copy sits
    ~14 px lower on the test emulator: Android centres on the whole screen, the page below the
    status bar. The native fade was lengthened to 500 ms to blend it.)
  - The intro (CSS) starts once the app has rendered underneath (`playSplash()` in an `App`
    effect), held until the Android native splash has finished fading. It first started at first
    paint, but on a cold start the phone is busy loading the app then, and the animation froze for
    ~2 s and jumped to its end (seen in emulator frame captures). The tile fades into a soft aura,
    the document lifts, a light sweeps across it, the check is "stamped" with a ripple,
    "SiteVerify" rises in letter by letter (Verify in green), then the tagline and
    "KH Group · Sustaniq".
  - Server wake-up: `/api/health` is pinged immediately. The splash waits for it up to 5 s total
    (user's choice), showing "Waking up the server…" after 2.4 s, then opens the app anyway.
    Offline: no wait, shows "No signal — you can still add bills". The server is pinged again when
    the app comes back after 10+ min. Login shows a "server is waking up" note after 5 s.
  - Measured (emulator Chrome): awake → app at ~1.9 s after the animation starts; asleep → hint at
    2.4 s, app at 5.0 s; offline → 2.8 s; reload in the same session → no splash. Production
    build: animation starts ~0.5 s after opening.
- **Android v1.0.1** (code 2): new launcher icon and native splash (from the live icons via
  `bubblewrap update`), navy `backgroundColor`, 500 ms native fade. Installed as an update over
  v1.0.0 on the emulator (same signing key), and the cold launch was checked frame by frame: home
  icon → native navy splash → identical web frame → animation → app.
- Commits: `db3d1cc` (icons + splash), `2d4feef` (docs), `369bb41` (intro after first render),
  then the regenerated `android/` project.

### 2026-10-05 — Android app (APK) and iPhone home-screen support (home)

- Approach: a Trusted Web Activity (Google's Bubblewrap), not a rewrite. The APK opens
  `vsitebill-app.onrender.com` full-screen in Chrome, so logic, UI and backend are exactly the web
  app's, and every deploy reaches the app with no reinstall. Capacitor was rejected because it
  would need a new APK per UI change and breaks Google sign-in for the Drive connect.
- Website changes (`87a76f8`): `.well-known/assetlinks.json` (verified by Google's Digital Asset
  Links API); manifest `start_url` `/login` → `/` (installed users were shown the login screen
  every launch); iPhone: opaque `default` status bar (white text on the light app was unreadable),
  `viewport-fit=cover`, and bottom padding for the home indicator via `--safe-bottom`.
- `android/`: `twa-manifest.json` + generated Gradle project. App id `in.sustaniq.siteverify`,
  v1.0.0 (code 1), portrait, starts at `/`. Signing key kept outside the repo in
  `C:\Users\vijay\SiteVerify-android-signing\` (password in `PASSWORD.txt` there). APK/AAB and keys
  are git-ignored.
- This machine now has Android cmdline-tools (also copied to `<sdk>/tools` for Bubblewrap),
  build-tools 36.1.0, and an emulator `SiteVerify_Pixel` (Android 15, Google Play image).
- Verified on the emulator against the live site, creating no data: full-screen with no address
  bar, navy status bar; login (took ~60 s because the free Render API was asleep); Add bill sheet;
  "Take a photo" opens the phone's own camera app and the photo comes back into the bill form;
  the empty-form check blocks sending; Android back steps back through screens; relaunch goes
  straight to the logged-in home; the offline cache controls the app from the second launch.
- Not checked: a real iPhone (no Mac or iPhone here), and opening the Android app in airplane
  mode (the offline cache is in place; the website build was checked offline earlier).
- First-launch notes for real phones: Android asks once to allow Chrome to use the camera; a
  phone that has never opened Chrome shows Chrome's welcome screen once.
- Structure: at the user's request the mobile app is kept separate from the web app. Everything
  is in the top-level `android/` folder with its own `android/README.md`; the main README only
  points to it (`3ff2e2b`, `dddd70b`). The only Android-related file outside it is
  `frontend/public/.well-known/assetlinks.json`, which the website has to serve.
- Discussed and agreed the OCR plan for later (see open item 6).

### 2026-10-05 — Full test pass, redesign merged, permission and admin fixes (home)

- Tested everything on the redesign branch: the 74 backend tests, a script calling all 34 API
  endpoints as anonymous / supervisor / accountant / admin, and a click-through of every screen and
  button for all three roles (including offline send and the production build opening offline).
  Test records were removed afterwards by restoring a database backup.
- **Merged `ui-redesign` into `main`** (`ea02c99`). CI passed; the live bundle has the new screens
  and the API has the notifications endpoint (migration `d0dc350e48df` ran on production).
- Fixes found by the test pass (all were also on the live site before):
  1. Supervisors could edit, flag or match any bill through the API. `PATCH /api/deliveries/<id>`
     is now accountant/admin only.
  2. Supervisors could read other supervisors' bills (`GET /api/deliveries/<id>`, and the project
     bill list without `?uploadedByMe=1`). Now they only ever see their own (404 otherwise).
  3. `save-to-drive` is now accountant/admin only.
  4. Admin "Set new password" on a reset request: the new password disappeared immediately (the
     request left the pending list), so it could never be relayed. It now stays until "Done".
  5. Non-numeric or negative ordered/delivered in a review caused a 500. Now a 400, and a bad
     request changes nothing.
  6. New admin buttons: "Reset password" per user (confirm step; not on your own account), and
     "Edit" per project (name and colour; the code can't change).
  - Small: Back from a bill opened via an alert returns to Alerts; the waiting-for-signal card puts
    its status on its own line so long vendor names aren't cut off; admin form inputs show a focus
    outline; Users says "bills" instead of "uploads".
  - 12 new tests in `backend/tests/test_bill_permissions.py` (86 total).
- The API's root address (`localhost:5000/`, which the backend preview opens, and
  `vsitebill-api.onrender.com`) showed Flask's bare "Not Found". It now shows "SiteVerify API is
  running" with a button to the app (`FRONTEND_URL`). Test added (87 total).
- This machine: git identity set for this repo only (`vijay hanumandla`), matching office commits.

### 2026-10-05 — UI redesign: remaining screens restyled (home, branch `ui-redesign`)

- Home machine set up: Python 3.14.7 (winget), backend venv, `npm install`, local SQLite via
  `flask db upgrade`. `backend/.env` was copied from the template with empty values, so Google Drive
  doesn't work locally until the `GOOGLE_*` values are filled in from Render.
- New `components/ProjectHero.tsx`: the colour project header (back button, code/name, Drive pill,
  a frosted strip of counts). Used by the supervisor Project screen (sent today / waiting / flagged)
  and the accountant ProjectGallery (pending / flagged / matched). The project gradients moved to
  `lib/projectColors.ts`.
- Restyled supervisor Project (glass cards, `FilterTabs`, empty states), the camera/gallery choice
  sheet (frosted bottom sheet over the dimmed project), the bill details form (shared `Field`,
  Retake button on the photo, sticky send bar) and the success screen; accountant ReviewDelivery
  (large photo, Drive chip, comparison card, sticky Flag / Confirm match bar); ForgotPassword.
- Fixes found along the way:
  - `Field` error and focus outlines never showed: the glass box-shadow cancelled Tailwind's `ring`.
    Now uses `outline`, which also fixes the Profile change-password form.
  - ReviewDelivery ignored the `from` state that Home and the Review queue pass, so back and save
    always went to the project gallery. Now they return to where the bill was opened from.
  - The comparison card said "Quantity mismatch / Extra 300" before any ordered quantity was
    entered. It now shows a neutral "Enter both quantities to compare".
  - Wording: "Deliveries logged" → "Bills logged" (admin), "challan" → "bill" (Add bill).
- Verified in the preview at phone size with temporary test bills, then deleted them (rows, alerts,
  photos): supervisor add-bill flow end to end, including validation; accountant flag/match
  returning to the right screen; every tab for all three roles. Lint (no errors) and build pass.

### 2026-10-03 — "New version ready" banner

- Problem (seen on the live site): the offline cache (service worker, `autoUpdate`) installs a new
  deploy in the background and takes over, but the open page keeps running the old code until it's
  reloaded again.
- `frontend/src/components/UpdateBanner.tsx`, shown at the top of every screen via `PhoneShell`:
  when a new version replaces the one the page started with, it shows "A new version of SiteVerify
  is ready" with **Update** (reloads) and **×** (dismiss). It doesn't reload automatically, so a
  half-filled bill isn't lost. It also checks for new versions when the app returns to the
  foreground and every 30 min, because an app left open never navigates and the browser wouldn't
  look otherwise. The service-worker setup is unchanged, so people already using the app don't get
  stuck on an old version.
- Verified with a real production build (new `siteverify-frontend-build` preview in
  `.claude/launch.json`, serving `vite preview` on :4173):
  - First visit: no banner.
  - Built a "version B" while the page stayed open: the foreground check showed the banner, with
    the page still on version A.
  - Tapping Update loaded version B and the banner went away. The test change was reverted.
- Live (`e1588cb`): CI passed and the live bundle contains the banner. A browser tab already open
  on the previous version needed two reloads to pick it up: the first lets the browser find the new
  version, the second runs it. From now on, every deploy shows the banner instead.

### 2026-10-03 — Accountants get view-only Google Drive access

- New `GET /api/office/drive` (accountant + admin only) returns whether Drive is connected, the
  account / Shared Drive name, and the root and per-project folder links. The refresh token is
  never included. Connect, disconnect and Shared-Drive switching stay admin-only.
  `require_role()` now accepts several roles.
- Accountant dashboard: a "Bills archive in Google Drive" card with an **Open ↗** link, or a
  "not connected yet" note. Each project gallery header has a **Drive ↗** link to that project's
  folder. Admin's Drive card reminds them to give accountants Viewer access.
- Opening the links also needs **Google-side permission**: the accountant's Google account must be
  a **Viewer** on the folder (My Drive: share the "SiteVerify Bills" folder; Shared Drive: add them
  as a member with the Viewer role). Viewers can look but can't delete or edit.
- 9 new tests (66 total): role access, not-connected state, links returned, no secrets leaked,
  accountants still blocked from connect/disconnect/switch.
- Verified live (`0fb9ebb`): CI passed. On the live API, the supervisor gets 403 and the accountant
  gets the links but 403 on the admin connect route. The live accountant dashboard shows the Drive
  card, and the KH-PRJ-014 gallery's Drive link opens that project's folder. It took one extra
  reload to appear (see open item 4b).

### 2026-10-03 — Roadmap step 9: scaling

Measured on the live site first, then fixed what the numbers showed:

- **Slow first action (login / send / match):** Render's free plan puts the backend to sleep after
  15 minutes with no requests, and the next request waits for it to start back up. That's not a
  code bug. When awake: gallery 0.24 s, health 0.35 s, login about 1 s (password hashing on the free
  plan's small CPU share). Options are in open item 5.
- **A slow phone upload does *not* block other users.** A request trickled in at 10 KB/s didn't
  delay a parallel request: Render's proxy buffers uploads before they reach the app.
- **Requests were processed one at a time:** 6 simultaneous logins finished 0.65 s apart (the
  sixth waited 4.1 s). New `backend/gunicorn.conf.py`: gthread worker with 8 threads, so work that
  waits on Postgres, Supabase or Drive overlaps; 120 s timeout. CPU-bound work like password
  checks still needs a bigger instance to run in parallel. CI now boots gunicorn with this config
  and fires 10 concurrent requests. `gunicorn==26.2.0` is now pinned in `requirements.txt`.
- **Photos shrunk on the phone before upload/queue** (`frontend/src/lib/compressImage.ts`):
  longest side 2000 px, JPEG 80%. A 6.8 MB test image became 705 KB in 0.3 s with small printed
  figures still clearly readable. If the browser can't decode a photo, the original is sent.
- **Gallery thumbnails load only when scrolled near** (`AuthImage`). Before, opening a gallery
  downloaded every bill's full photo (3 live bills = 18.7 MB). With 12 test bills, 6 loaded on open
  and the rest on scroll.
- **Database:** migration `d5267578692f` adds indexes on deliveries (project+upload time, uploader,
  status). `pool_pre_ping` stops stale connections failing the first request after the server
  wakes. The admin user list no longer runs 2 queries per user; a test pins this (it was 8 → 28
  queries after adding 10 users, and is now constant). 57 tests in total.
- Checked and *not* an issue: lazy-loading each bill's uploader. SQLAlchemy reuses users it has
  already loaded, so the cost grows with the number of people, not bills.
- Not done yet: pagination of very long bill lists, and small thumbnail files. Worth doing once a
  project has thousands of bills.
- **Verified live (commit `9a96b4e`):**
  - CI passed, including the new gunicorn smoke test.
  - The Render log shows `Using worker: gthread` (earlier deploys said `sync`) and the index
    migration running on production Postgres.
  - The live frontend bundle contains the photo-shrinking and lazy-thumbnail code.
- **Trade-off measured on live:** with logins and gallery loads mixed, galleries now return in
  0.7–1.9 s while logins run, instead of queuing behind them. But **6 logins in the same second**
  now all finish around 5 s, where before they were served one after another (0.9 → 4.1 s, average
  ~2.5 s). Logins are pure CPU work, and the free plan's CPU slice is the ceiling; threads share it
  evenly. Kept, because real traffic is mostly galleries and uploads, and a login lasts 7 days. A
  paid instance with more CPU fixes both cases.

### 2026-10-03 — Roadmap step 6: CI/CD

- `.github/workflows/ci.yml` runs on every push to `main` and every pull request. Two jobs: backend
  `pytest` on Python 3.14, and frontend `npm ci` + `npm run lint` + `npm run build` on Node 24.
- Render's auto-deploy for **both** services (`vsitebill-api`, `vsitebill-app`) is now set to
  "After CI Checks Pass" (Render → service → Settings → Deploy → Auto-Deploy). It was set in the
  dashboard; `render.yaml` records it as `autoDeployTrigger: checksPass`.
- Replaced the deprecated `Model.query.get()` with `db.session.get()` across the backend. This
  removed the warnings the tests had been silencing, and was the first change sent through the full
  CI-then-deploy chain.
- **Verified the gate end to end:** after the push, the live API stayed on the old commit while CI
  ran. CI passed and Render then auto-deployed `e2ef4f2`.
- **Fixed a live-site bug found while checking:** opening or refreshing any page other than `/`
  (e.g. `/login`, `/supervisor`, or the `/admin?drive=…` page the Google Drive connect flow returns
  to) gave Render's "Not Found". The rewrite rule in `render.yaml` had never been applied (same cause
  as the missing `DATABASE_URL`). Added it in the dashboard (vsitebill-app → Redirects/Rewrites:
  `/*` → `/index.html`, Rewrite). All routes now return 200.
- Checked on the live site: the supervisor's All bills tab shows the user's real bills from today
  and yesterday, with photos served from Supabase.

### 2026-10-03 — Roadmap step 5: automated tests

- Added a pytest suite in `backend/tests/` (54 tests, ~40 s):
  - `test_auth.py`: login, wrong/unknown credentials (same error either way), token checks,
    forgot-password not revealing which numbers have accounts.
  - `test_permissions.py`: every admin route returns 401 to anonymous users and 403 to supervisors
    and accountants.
  - `test_deliveries.py`: upload → login-protected photo access → flag → match, bills persist, the
    per-project and office counts, the supervisor's today view, Save to Drive with no account, and
    a regression test for the IST timestamp bug.
  - `test_admin.py`: create user (who can then log in), duplicate/invalid input, the full
    password-reset flow, creating a project.
  - `test_migrations.py`: fails if `models.py` changes without a migration. Verified by adding a
    column temporarily and watching it fail.
- `create_app()` now takes an optional `test_config`, so tests use a temporary SQLite database and
  upload folder with the S3 and Google settings blanked; they never touch real storage. The schema
  is built through the real migrations.
- New `backend/requirements-dev.txt` (pytest) and `backend/pytest.ini`. Removed a deprecated call
  from `backend/migrations/env.py`.
- **Supervisor project screen** now has three tabs: Waiting to send (the offline queue) · Sent today
  · All bills. Previously it showed only today's bills, so older ones disappeared from the
  supervisor's view. Each card shows the date, quantity, PO number and status, plus the office's
  note when a bill is flagged. The bill card body is now shared with the accountant gallery
  (`frontend/src/components/BillSummary.tsx`). A test now covers the supervisor's "all my bills" query
  (55 tests).
- Note: the local app and the live site have separate databases. A bill added on one doesn't show
  on the other.

### 2026-10-03 — Two-machine workflow docs

- Added `CLAUDE.md` (instructions Claude Code loads automatically on any machine), this progress
  log, `docs/PROJECT_OVERVIEW.md`, and a `README.md` with setup steps for a new machine.

### 2026-10-02 — Roadmap steps 1 & 2, production database fix, gallery redesign

- **Technical guide written** as a Claude Docs doc (link above): architecture, every design choice
  explained, and the production roadmap.
- **Roadmap step 1: Flask-Migrate/Alembic** replaced the hand-rolled `migrations.py` patcher.
  Baseline migration: `backend/migrations/versions/270b5432bd40_baseline_schema.py`. App startup no
  longer calls `db.create_all()`. (commit `786033f`)
- **Found and fixed a production problem:** `vsitebill-api` had **no `DATABASE_URL`** set, so the
  live site had been silently running on a throwaway SQLite file that was wiped on every deploy. The
  `vsitebill-db` Postgres had never been used. Fixed on Render:
  - added `DATABASE_URL` (linked to `vsitebill-db`) and `FLASK_APP=app.py`;
  - start command is now `flask db upgrade && gunicorn app:app`;
  - pinned the driver to `postgresql+psycopg2://` in `config.py`, because SQLAlchemy had picked the
    uninstalled psycopg v3 (commit `271b834`).
  - Consequence: production Postgres started empty and was seeded with the demo accounts and the 3
    starter projects. Anything created on the live site before this, including the Google Drive
    connection, was already lost to the SQLite resets.
- **Roadmap step 2: photo storage.** New `backend/siteverify/storage.py` uses a generic
  S3-compatible client (boto3, SigV4, path-style addressing). `/uploads/<file>` stays login-protected
  and redirects to a 5-minute signed URL. Falls back to local disk when `S3_*` isn't set.
  Cloudflare R2 was tried first but abandoned (it requires a card, which was declined), and replaced
  with **Supabase Storage**, which needs no card. Bucket: `siteverify-bills`. Verified the full round
  trip locally against the real bucket. The user added the five `S3_*` env vars on Render and
  deployed. (commit `77540b5`)
- **Accountant gallery redesign:** All / Pending / Flagged / Matched tabs with counts. "Flagged" is
  the existing "Flag for follow-up" action (API status `REVIEW`) and was previously mixed in with new
  uploads under "To review". Bill cards show delivered/ordered/PO/note/uploader/Drive status. The
  dashboard shows Pending / Flagged / Matched-this-month tiles plus per-project counts. The review
  screen shows the current status. (commit `25d1bf5`)
- **Timezone bug fixed:** timestamps were shown 5h30m early (UTC read as local time). Now serialized
  with an explicit UTC offset via `iso_utc()` in `models.py`.
- Wording standardized on "bill"; the greeting now follows the time of day.
- Verified that bills persist across a backend restart: 8 test bills created, flagged and matched,
  then confirmed, then deleted again (database rows and bucket objects).

### 2026-09-26 — Google Drive sync, admin deliveries view

- Google Drive sync: one admin-connected Google account (OAuth2 with PKCE; scopes `drive.file`,
  `drive.metadata.readonly`, `openid`, `userinfo.email`). A root folder plus one folder per project,
  created eagerly, with Shared Drive support. The accountant's "Save to Drive" uploads the bill
  renamed `<PROJECT-CODE>-<seq>-<vendor>-<date>.jpg` with per-project numbering. (commit `9274dfa`)
- Admin Deliveries tab (all bills across projects) and clickable overview tiles.
- Fixed the office stats query that used SQLite-only `strftime()`, which broke on Postgres; also
  cleaned up dev artifacts. (commit `c544119`)

### 2026-09-19 — Initial build and deployment config

- Built the app from the Claude Design canvas: React 19 + TypeScript + Vite + Tailwind v4 frontend,
  Flask + SQLAlchemy backend, JWT auth with role-based routes (supervisor / accountant / admin).
- Demo login accounts only, no fabricated records. Authenticated photo viewer. Admin panel for
  users, projects and admin-mediated password resets.
- Native camera capture; offline-first upload queue (IndexedDB) plus a PWA service worker.
- Render deployment config (`render.yaml`). (commits `1cec603`, `d4d9957`)

---

## Template for a new entry

```markdown
### YYYY-MM-DD — Short title (office/home)

- What changed (with commit hashes)
- What was verified, and how
- Anything left half-done, or decisions waiting on the user
```
