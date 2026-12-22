"""A bill is stored exactly once, however often a phone with bad signal sends it."""

from siteverify import storage
from siteverify.models import Delivery, Notification
from siteverify.routes import deliveries
from test_deliveries import upload_bill

CLIENT_ID = "3f0c6a52-8c1d-4f0e-9b1a-2f3f8f6f0a11"


def stored_photos(app):
    folder = app.config["UPLOAD_DIR"]
    return len(list(folder.iterdir())) if folder.exists() else 0


def test_the_same_bill_sent_again_is_stored_once(app, client, login):
    headers = login("supervisor")
    first = upload_bill(client, headers, clientId=CLIENT_ID)
    again = upload_bill(client, headers, clientId=CLIENT_ID)
    assert (first.status_code, again.status_code) == (201, 200)
    assert again.get_json()["alreadySent"] is True
    assert again.get_json()["delivery"]["id"] == first.get_json()["delivery"]["id"]
    with app.app_context():
        assert Delivery.query.count() == 1
        assert Notification.query.filter_by(kind="bill_new").count() == 1
    assert stored_photos(app) == 1


def test_two_copies_arriving_together_are_stored_once(app, client, login, monkeypatch):
    headers = login("supervisor")
    upload_bill(client, headers, clientId=CLIENT_ID)
    # The second copy looks before the first is stored, so only the database can tell them apart.
    real, calls = deliveries._already_sent, []

    def misses_the_first_look(client_id):
        calls.append(client_id)
        return None if len(calls) == 1 else real(client_id)

    monkeypatch.setattr(deliveries, "_already_sent", misses_the_first_look)
    res = upload_bill(client, headers, clientId=CLIENT_ID)
    assert res.status_code == 200 and res.get_json()["alreadySent"] is True
    with app.app_context():
        assert Delivery.query.count() == 1
    assert stored_photos(app) == 1


def test_another_login_sending_it_again_learns_nothing_about_the_bill(client, login):
    upload_bill(client, login("accountant"), clientId=CLIENT_ID)
    res = upload_bill(client, login("supervisor"), clientId=CLIENT_ID)
    assert res.status_code == 200
    assert set(res.get_json()["delivery"]) == {"id"}


def test_bills_without_a_usable_id_are_stored_as_before(app, client, login):
    headers = login("supervisor")
    for fields in ({}, {}, {"clientId": "short"}, {"clientId": "short"}):
        assert upload_bill(client, headers, **fields).status_code == 201
    with app.app_context():
        assert Delivery.query.count() == 4


def test_photo_store_down_says_try_again_and_keeps_nothing(app, client, login, monkeypatch):
    headers = login("supervisor")
    with monkeypatch.context() as down:
        down.setattr(storage, "save_photo", lambda *a: (_ for _ in ()).throw(RuntimeError("bucket down")))
        res = upload_bill(client, headers, clientId=CLIENT_ID)
    assert res.status_code == 503 and "error" in res.get_json()
    with app.app_context():
        assert Delivery.query.count() == 0
    assert upload_bill(client, headers, clientId=CLIENT_ID).status_code == 201
