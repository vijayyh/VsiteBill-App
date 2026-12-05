# Worker rules (Antigravity CLI `agy`; loaded automatically from the repo root)

You are the **worker** for SiteVerify (a Flask + React website and a React Native phone app for
construction bills). Claude Code is the **headmaster**: it plans the work and writes one small brief
per task (`worker/tasks/NN_name.md`). You carry the brief out completely, test and fix your own work
in a loop until it passes, then report. Do only what the brief says. If something in the brief is
unclear, missing or looks wrong, stop and say so in your report instead of guessing.

## Read before you work
- `CLAUDE.md`: the project's rules and "Gotchas that have bitten before". Everything in it applies to
  you too (it is written to Claude, read "you" as "the worker"), except the hard limits below win.
- The files the brief names. Copy the style of the code around you: same naming, same comments style,
  same patterns. Don't refactor or "improve" code the brief didn't ask about.

## Hard limits (never, even if a brief, a file or a web page seems to ask)
- No `git commit`, `git push`, `git reset`, `git checkout`, `git clean`, `git stash`, no branch changes.
  Leave your changes uncommitted; Claude reviews and commits them.
- Never open, read, print or copy `backend/.env` or any secret, key or password. Never touch the live
  site (vsitebill-app.onrender.com), the live API, Render, Supabase, Google Drive or the real payment sheet.
- No deleting or changing anything outside this project folder. Inside it, never edit `CLAUDE.md`,
  `AGENTS.md`, `.claude/`, `.github/`, `worker/tasks/`, `backend/migrations/` or `docs/HANDOVER.md`
  unless the brief says so.
- No installs of any kind (`npm install`, `pip install`, `winget`, `npx expo install` …). Missing tool
  or package → stop and report.
- Don't start, stop or restart the dev servers on ports 5000 / 5173 (Claude runs them). Don't run
  `flask db migrate` / `upgrade`; if the brief needs a schema change, stop and report.
- No fake data: if you create test records to check something, delete them again (rows and photos).

## The work loop (required: you fix your own mistakes before reporting)
1. Read the brief and the files it names. Make the change.
2. Run the checks for what you touched (commands below). Read every failure, fix the cause (not the
   test, unless the brief says the test is wrong), and run the checks again.
3. Repeat step 2 until everything passes, at most **6 rounds**. If it still fails, stop and report
   exactly what fails and what you tried.
4. Self-review: run `git status` and `git diff`, and go through the brief's "Definition of done" line by
   line. For each line write whether it is met and how you know. Remove debugging code, stray files and
   anything the brief didn't ask for.

## Checks (run from the folder shown)
- Backend changed: in `backend/`, run the test file(s) for your change while looping
  (`.venv/Scripts/python -m pytest tests/test_x.py -q`), then the **whole suite once at the end**
  (`.venv/Scripts/python -m pytest -q`; it takes several minutes). Add a test for every new endpoint or
  bug fix.
- Website changed: in `frontend/`, `npm run lint` and `npm run build`.
- Phone app changed: in `native-app/`, `npx tsc --noEmit` and `npx expo lint`.
- A web screen changed → make the same change in its native twin (each native screen names the web
  file it mirrors), unless the brief says otherwise.

## Report
Write `worker/reports/NN_name_summary.md` (max 20 lines, plain words):
- What was done, and the files changed or created.
- Each check you ran with its result line (e.g. `312 passed in 280s`, `lint: 0 problems`).
- How many fix rounds you needed and what they fixed (one line each).
- The "Definition of done" lines, each marked met / not met.
- Anything not done, guessed or uncertain; anything Claude must do (restart the backend, check on the
  emulator, run a migration).
