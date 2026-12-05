"""Gunicorn settings, picked up automatically because the start command runs
`gunicorn app:app` from this directory.

Most of a request's time here is spent waiting on the network (Postgres,
Supabase Storage, Google Drive), so a single process with several threads
lets other users' requests run during that wait instead of queuing behind it.
"""

import os

# Render sets WEB_CONCURRENCY from the instance's CPU count (1 on the free plan).
workers = int(os.environ.get("WEB_CONCURRENCY", 1))
worker_class = "gthread"
# 4 threads keeps concurrent I/O waits fast while staying within Render's 512 MB free RAM.
threads = int(os.environ.get("GUNICORN_THREADS", 4))

# Saving a large bill photo to Google Drive can take longer than gunicorn's
# 30-second default.
timeout = 120


def post_worker_init(worker):
    """Once the worker that serves requests has started: keep the free-plan servers awake
    (siteverify/keepalive.py). Only on Render (where RENDER_EXTERNAL_URL is set).

    In the worker, not the master: the master starts workers by copying (forking) itself, and a
    copy taken while the pinger is mid-HTTPS-call inherits a held OpenSSL lock that's never
    released, so the worker then hangs on the next thing that uses OpenSSL (checking a password at
    login). Nothing is forked after this, so the thread is safe here.
    """
    from siteverify import keepalive

    # Written through gunicorn's own log so it shows in Render's logs (Python's default logging
    # setup hides info messages); a failed ping is a warning, which shows either way.
    if keepalive.start():
        worker.log.info("Keep-alive: pinging this server's /api/keepalive every %g minutes", keepalive.settings()[1])
