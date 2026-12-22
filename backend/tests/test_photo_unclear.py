import io
from types import SimpleNamespace

import pytest

from siteverify import ocr


def send(client, headers, **extra):
    return client.post(
        "/api/projects/kh-014/deliveries",
        data={"photo": (io.BytesIO(b"x"), "b.jpg"), "vendor": "UltraTech", **extra},
        headers=headers,
        content_type="multipart/form-data",
    )


def test_a_bill_sent_with_an_unclear_photo_is_marked_for_the_office(client, login):
    supervisor, office = login("supervisor"), login("accountant")
    clear = send(client, supervisor).get_json()["delivery"]
    unclear = send(client, supervisor, photoUnclear="1").get_json()["delivery"]
    assert clear["photoUnclear"] is False
    assert unclear["photoUnclear"] is True
    assert client.get(f"/api/deliveries/{unclear['id']}", headers=office).get_json()["delivery"]["photoUnclear"] is True


@pytest.mark.parametrize(("text", "unreadable"), [("", True), ("a 1", True), ("Om Sai Traders cement 5 bags 2,000", False)])
def test_a_photo_with_next_to_no_writing_is_called_unreadable(client, login, monkeypatch, text, unreadable):
    monkeypatch.setattr(ocr, "configured", lambda: True)
    empty = dict.fromkeys(["vendor", "item", "delivered", "poNumber"])
    reading = SimpleNamespace(provider="test", text=text, fields=empty)
    monkeypatch.setattr(ocr, "read_bill_pages", lambda photos: (reading, []))
    res = client.post(
        "/api/ocr/bill", data={"photo": (io.BytesIO(b"x"), "b.jpg")}, headers=login("supervisor"), content_type="multipart/form-data"
    )
    assert res.status_code == 200, res.get_json()
    assert res.get_json()["unreadable"] is unreadable
