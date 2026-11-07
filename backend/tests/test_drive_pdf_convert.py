"""One-off conversion of bills already in Drive as page images into one PDF each."""

import io

from pypdf import PdfReader

from siteverify import drive
from siteverify.extensions import db
from siteverify.models import Delivery

from test_bill_pages import jpeg, send_photos
from test_office_drive import connect_fake_drive


class FakeDrive:
    """Files in one folder, as the old Drive save left them."""

    def __init__(self, files):
        self.files_by_id = {f["id"]: dict(f, trashed=False) for f in files}
        self.uploaded = []
        self._result = None

    def files(self):
        return self

    def get(self, fileId, fields, supportsAllDrives):
        self._result = self.files_by_id[fileId]
        return self

    def list(self, q, fields, pageSize, **kwargs):
        stem = q.split("name contains '")[1].split("'")[0]
        self._result = {"files": [f for f in self.files_by_id.values() if stem in f["name"] and not f["trashed"]]}
        return self

    def create(self, body, media_body, fields, supportsAllDrives):
        new_id = f"pdf{len(self.uploaded) + 1}"
        data = media_body.getbytes(0, media_body.size())
        self.uploaded.append((body["name"], data))
        self.files_by_id[new_id] = {"id": new_id, "name": body["name"], "mimeType": "application/pdf",
                                    "parents": body.get("parents"), "trashed": False}
        self._result = {"id": new_id, "webViewLink": f"https://drive.example/{new_id}"}
        return self

    def update(self, fileId, body, supportsAllDrives):
        self.files_by_id[fileId]["trashed"] = body["trashed"]
        self._result = {}
        return self

    def execute(self):
        return self._result


def old_style_bill(app, client, login, pages, name="KH-PRJ-014-003-UltraTechCement-2026-11-01"):
    bill = send_photos(client, login("supervisor"), *pages).get_json()["delivery"]
    files = [{"id": "img1", "name": f"{name}.jpg", "mimeType": "image/jpeg", "parents": ["folder014"]}]
    files += [{"id": f"img{n}", "name": f"{name}-p{n}.jpg", "mimeType": "image/jpeg", "parents": ["folder014"]}
              for n in range(2, len(pages) + 1)]
    files.append({"id": "other", "name": "KH-PRJ-014-004-Other-2026-11-02.jpg", "mimeType": "image/jpeg",
                  "parents": ["folder014"]})
    with app.app_context():
        db.session.get(Delivery, bill["id"]).drive_file_id = "img1"
        db.session.commit()
    return bill, files


def run(client, login, **body):
    return client.post("/api/admin/drive/convert-to-pdf", json=body, headers=login("admin"))


def test_a_three_page_bill_becomes_one_pdf_and_the_old_images_go_to_trash(app, client, login, monkeypatch):
    connect_fake_drive(app)
    pages = [jpeg("red"), jpeg("green"), jpeg("blue")]
    bill, files = old_style_bill(app, client, login, pages)
    fake = FakeDrive(files)
    monkeypatch.setattr(drive, "_service", lambda: fake)

    res = run(client, login)
    assert res.status_code == 200
    assert res.get_json()["results"] == [{"id": bill["id"], "vendor": "UltraTech Cement", "outcome": "converted"}]
    (name, data), = fake.uploaded
    assert name == "KH-PRJ-014-003-UltraTechCement-2026-11-01.pdf"  # same name, now a PDF
    assert [p.images[0].data for p in PdfReader(io.BytesIO(data)).pages] == pages
    assert [fake.files_by_id[i]["trashed"] for i in ("img1", "img2", "img3", "other")] == [True, True, True, False]
    with app.app_context():
        saved = db.session.get(Delivery, bill["id"])
        assert saved.drive_file_id == "pdf1" and saved.drive_web_view_link == "https://drive.example/pdf1"

    # Running it again changes nothing.
    again = run(client, login).get_json()["results"]
    assert again == [{"id": bill["id"], "vendor": "UltraTech Cement", "outcome": "already PDF"}]
    assert len(fake.uploaded) == 1


def test_it_works_in_batches(app, client, login, monkeypatch):
    connect_fake_drive(app)
    files = []
    for n in range(3):
        _, f = old_style_bill(app, client, login, [jpeg("red")], name=f"KH-PRJ-014-00{n}-X-2026-11-0{n + 1}")
        files += f[:-1]
    ids = []
    with app.app_context():
        for d, f in zip(Delivery.query.order_by(Delivery.id).all(), [f for f in files]):
            d.drive_file_id = f["id"] = f"img-{d.id}"
            ids.append(d.id)
        db.session.commit()
    fake = FakeDrive(files)
    monkeypatch.setattr(drive, "_service", lambda: fake)

    first = run(client, login, limit=2).get_json()
    assert [r["id"] for r in first["results"]] == ids[:2] and first["remaining"] == 1
    second = run(client, login, limit=2, after=first["after"]).get_json()
    assert [r["id"] for r in second["results"]] == ids[2:] and second["remaining"] == 0
    assert len(fake.uploaded) == 3


def test_a_bill_whose_photo_is_missing_is_reported_and_the_rest_carry_on(app, client, login, monkeypatch):
    connect_fake_drive(app)
    bill, files = old_style_bill(app, client, login, [jpeg("red")])
    with app.app_context():
        d = db.session.get(Delivery, bill["id"])
        (app.config["UPLOAD_DIR"] / d.photo_filename).unlink()
    fake = FakeDrive(files)
    monkeypatch.setattr(drive, "_service", lambda: fake)
    (result,) = run(client, login).get_json()["results"]
    assert result["outcome"].startswith("failed")
    assert fake.files_by_id["img1"]["trashed"] is False and fake.uploaded == []


def test_only_admins_can_run_it(client, login):
    assert client.post("/api/admin/drive/convert-to-pdf", json={}, headers=login("accountant")).status_code == 403
