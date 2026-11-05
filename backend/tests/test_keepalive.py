"""Keeping the free-plan servers awake: /api/keepalive and the background pinger (keepalive.py)."""

import threading

from siteverify import keepalive


def test_keepalive_answers_without_a_login_and_touches_the_database(client, monkeypatch):
    queries = []
    from siteverify.extensions import db

    real = db.session.execute
    monkeypatch.setattr(db.session, "execute", lambda stmt, *a, **k: queries.append(str(stmt)) or real(stmt, *a, **k))
    res = client.get("/api/keepalive")
    assert res.status_code == 200
    assert res.get_json() == {"status": "ok"}
    assert "SELECT 1" in queries


def test_health_is_unchanged(client):
    assert client.get("/api/health").get_json() == {"status": "ok"}


def test_it_only_runs_on_the_live_server():
    assert keepalive.settings({}) is None  # a laptop, the tests, CI
    assert keepalive.settings({"RENDER_EXTERNAL_URL": "https://vsitebill-api.onrender.com"}) == (
        "https://vsitebill-api.onrender.com",
        10,
    )
    assert keepalive.settings({"RENDER_EXTERNAL_URL": "https://x.onrender.com", "KEEPALIVE": "off"}) is None
    assert keepalive.settings({"KEEPALIVE_URL": "https://y.example", "KEEPALIVE_MINUTES": "5"}) == ("https://y.example", 5)
    # Nonsense or too-small intervals fall back to something safe.
    assert keepalive.settings({"RENDER_EXTERNAL_URL": "https://x", "KEEPALIVE_MINUTES": "soon"})[1] == 10
    assert keepalive.settings({"RENDER_EXTERNAL_URL": "https://x", "KEEPALIVE_MINUTES": "0"})[1] == 1


def test_a_ping_calls_the_public_keepalive_address(monkeypatch):
    seen = []

    class Answer:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    def fake_urlopen(request, timeout):
        seen.append((request.full_url, timeout))
        return Answer()

    monkeypatch.setattr(keepalive.urllib.request, "urlopen", fake_urlopen)
    assert keepalive.ping_once("https://vsitebill-api.onrender.com/") is True
    assert seen == [("https://vsitebill-api.onrender.com/api/keepalive", 30)]


def test_a_failed_ping_never_stops_the_pinger(monkeypatch):
    def broken(request, timeout):
        raise OSError("no route to host")

    monkeypatch.setattr(keepalive.urllib.request, "urlopen", broken)
    assert keepalive.ping_once("https://x") is False


def test_the_pinger_pings_straight_away_and_keeps_going(monkeypatch):
    pinged = threading.Event()
    monkeypatch.setattr(keepalive, "ping_once", lambda url: pinged.set() or True)
    thread = keepalive.start({"RENDER_EXTERNAL_URL": "https://x.onrender.com"})
    try:
        assert thread is not None and thread.daemon
        assert pinged.wait(5)
        assert thread.is_alive()  # waiting for the next round, not finished
    finally:
        thread.stop.set()
        thread.join(5)
    assert keepalive.start({}) is None
