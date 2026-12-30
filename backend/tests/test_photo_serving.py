"""Photos are passed on by the API itself (never a redirect to the bucket's own address, which
some networks block), and only to someone logged in."""

import io

from botocore.exceptions import ClientError

from siteverify import storage
from tests.test_deliveries import PHOTO_BYTES, upload_bill


class FakeBucket:
    def __init__(self, objects):
        self.objects = objects

    def get_object(self, Bucket, Key):
        if Key not in self.objects:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        data = self.objects[Key]

        class Body:
            def iter_chunks(self, size):
                stream = io.BytesIO(data)
                while chunk := stream.read(size):
                    yield chunk

        return {"Body": Body(), "ContentType": "image/jpeg", "ContentLength": len(data)}


def use_bucket(app, monkeypatch, objects):
    app.config.update(S3_ENDPOINT_URL="https://bucket.test", S3_ACCESS_KEY_ID="k", S3_SECRET_ACCESS_KEY="s", S3_BUCKET="b")
    monkeypatch.setattr(storage, "_client", lambda: FakeBucket(objects))


def test_bucket_photo_is_streamed_not_redirected(app, client, login, monkeypatch):
    use_bucket(app, monkeypatch, {"abc.jpg": PHOTO_BYTES})
    res = client.get("/uploads/abc.jpg", headers=login("accountant"))
    assert res.status_code == 200
    assert res.data == PHOTO_BYTES
    assert res.headers["Content-Type"] == "image/jpeg"
    assert res.headers["Content-Length"] == str(len(PHOTO_BYTES))
    assert "private" in res.headers["Cache-Control"]
    assert "Location" not in res.headers


def test_missing_bucket_photo_is_404(app, client, login, monkeypatch):
    use_bucket(app, monkeypatch, {})
    assert client.get("/uploads/gone.jpg", headers=login("accountant")).status_code == 404


def test_failing_bucket_is_503_not_a_crash(app, client, login, monkeypatch):
    # The bucket answering with an error of its own is a passing fault: the apps retry on 503.
    class BrokenBucket:
        def get_object(self, Bucket, Key):
            raise ClientError({"Error": {"Code": "InternalError", "Message": "Internal Server Error"}}, "GetObject")

    use_bucket(app, monkeypatch, {})
    monkeypatch.setattr(storage, "_client", lambda: BrokenBucket())
    res = client.get("/uploads/abc.jpg", headers=login("accountant"))
    assert res.status_code == 503
    assert res.headers["Retry-After"] == "5"
    assert "error" in res.get_json()


def test_bucket_photo_needs_a_login(app, client, monkeypatch):
    use_bucket(app, monkeypatch, {"abc.jpg": PHOTO_BYTES})
    assert client.get("/uploads/abc.jpg").status_code == 401


def test_local_photo_is_served_with_cache_header(client, login):
    headers = login("supervisor")
    url = upload_bill(client, headers).get_json()["delivery"]["photoUrl"]
    res = client.get(url, headers=headers)
    assert res.status_code == 200
    assert res.data == PHOTO_BYTES
    assert "private" in res.headers["Cache-Control"]


def test_the_buckets_client_is_made_once(app):
    """Making one is slow, and a list of bills asks for one photo per bill."""
    with app.app_context():
        app.config.update(S3_ENDPOINT_URL="https://bucket.test", S3_ACCESS_KEY_ID="a", S3_SECRET_ACCESS_KEY="b", S3_REGION="x")
        first = storage._client()
        assert storage._client() is first
        app.config["S3_ACCESS_KEY_ID"] = "new key"
        assert storage._client() is not first
