"""Keeps the free-plan servers awake.

Render's free plan puts the API to sleep after 15 minutes without a visitor, and the first request
after that waits up to a minute. Supabase's free plan pauses a database after about a week with no
activity. So, on the live server, a background thread calls this server's own public address at
/api/keepalive every 10 minutes: the call comes in from outside like a visitor's (so Render counts
it), and /api/keepalive runs a tiny query (so the database sees activity too).

It starts from gunicorn's `post_worker_init` hook (gunicorn.conf.py), inside the worker that serves
requests (never in the master, whose forking would copy a held OpenSSL lock into the worker), and
only where Render gives the server its public address (RENDER_EXTERNAL_URL) — so never on a laptop
or in the tests. KEEPALIVE=off turns it off; KEEPALIVE_MINUTES changes the interval.
"""

import logging
import os
import threading
import urllib.request

log = logging.getLogger("siteverify.keepalive")

# Under Render's 15 minutes, with room for a slow or failed call.
DEFAULT_MINUTES = 10


def ping_once(base_url: str, timeout: float = 30) -> bool:
    """Calls {base_url}/api/keepalive; True if it answered OK. Never raises."""
    url = base_url.rstrip("/") + "/api/keepalive"
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "SiteVerify-keepalive"})
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status == 200
    except Exception as e:  # a missed ping is retried next round; it must never stop the loop
        log.warning("Keep-alive ping to %s failed: %s", url, e)
        return False


def settings(env=None):
    """(base_url, minutes) to ping with, or None when keep-alive should not run here."""
    env = os.environ if env is None else env
    if env.get("KEEPALIVE", "").strip().lower() in ("off", "0", "false", "no"):
        return None
    base_url = (env.get("KEEPALIVE_URL") or env.get("RENDER_EXTERNAL_URL") or "").strip()
    if not base_url:
        return None
    try:
        minutes = float(env.get("KEEPALIVE_MINUTES") or DEFAULT_MINUTES)
    except ValueError:
        minutes = DEFAULT_MINUTES
    return base_url, max(1.0, minutes)


def start(env=None):
    """Starts the background pinger if this is the live server; returns the thread (or None)."""
    found = settings(env)
    if found is None:
        return None
    base_url, minutes = found
    stop = threading.Event()

    def loop():
        # A first ping straight away, then one every `minutes`, for as long as the server runs.
        while not stop.is_set():
            ping_once(base_url)
            stop.wait(minutes * 60)

    thread = threading.Thread(target=loop, name="keepalive", daemon=True)
    thread.stop = stop  # lets a test end it
    thread.start()
    log.info("Keep-alive: pinging %s/api/keepalive every %g minutes", base_url.rstrip("/"), minutes)
    return thread
