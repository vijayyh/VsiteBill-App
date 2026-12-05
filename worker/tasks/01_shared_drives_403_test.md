# Task 01: tests for the Shared drives list when Google says "no permission"

## Goal (one sentence)
`backend/tests/test_office_drive.py` has tests proving that `GET /api/admin/drive/shared-drives`
answers 200 with an empty list when Google refuses with 403, and still fails for other Google errors.

## Why
Commit 19a0522 made `drive.list_shared_drives()` return `[]` on a Google 403 (the admin's Drive
connection lacks the metadata scope), instead of the admin page showing a server error. It has no
test, so a later change could break it without anyone noticing.

## Context: read these first
- `backend/siteverify/drive.py`: `list_shared_drives()` (around line 189) and `_service()`.
- `backend/siteverify/routes/admin.py`: `drive_shared_drives()` (around line 399).
- `backend/tests/test_office_drive.py`: the file you add to; copy its style.
- `backend/tests/test_drive_pdf_convert.py`: how tests connect a fake Drive account
  (`connect_fake_drive`) and replace `drive._service` with a fake via `monkeypatch`.
- `backend/tests/conftest.py`: the `app`, `client` and `login` fixtures.

## Design (follow it)
- Don't change any code in `backend/siteverify/`. Tests only.
- Fake the Google client: monkeypatch `drive._service` to return a small fake whose
  `.drives().list(...).execute()` raises `googleapiclient.errors.HttpError`. Build the error with a
  response object that has `.status` (e.g. `httplib2.Response({"status": 403})`, or a tiny stand-in
  class with `status` and `reason`), and `content=b"insufficientPermissions"`.
- Make sure a Drive account counts as connected (reuse how `test_drive_pdf_convert.py` does it;
  import its helper or copy the few lines), so the route reaches `list_shared_drives()`.
- Three tests, named in the file's plain-sentence style:
  1. Google answers 403 → admin gets 200 and `{"sharedDrives": []}`.
  2. Google answers 500 → the error is not swallowed (the request does not answer 200 with an empty
     list). Check what the app does today for an unhandled exception in the test client and assert
     that; don't change the app to make it pass.
  3. Google lists two drives → 200 with exactly their `id` and `name`.

## Allowed
- Edit only `backend/tests/test_office_drive.py`, and write `worker/reports/01_shared_drives_403_test_summary.md`.

## Definition of done
- The three new tests pass: `.venv/Scripts/python -m pytest tests/test_office_drive.py -q` from `backend/`.
- The whole backend suite passes once at the end: `.venv/Scripts/python -m pytest -q`.
- `git diff --stat` shows only `backend/tests/test_office_drive.py` (plus your summary file, untracked).
- No real network calls: the tests pass with Google's servers unreachable.

## Report
Write worker/reports/01_shared_drives_403_test_summary.md as AGENTS.md "Report" says.
