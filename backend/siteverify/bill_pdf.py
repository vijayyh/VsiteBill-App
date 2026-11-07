"""One PDF per bill for the Google Drive archive: every page of the bill, in order, in a single file
(a bill whose total is on page 3 must not land in Drive as three unrelated images).

JPEG photos (what both apps upload) go into the PDF as they are, so nothing is re-compressed.
Other formats, and JPEGs whose EXIF says "rotate me", are converted once with Pillow. A page Pillow
can't open raises PdfError, and the caller falls back to uploading the images as before.
"""

import io

from PIL import Image, ImageOps, UnidentifiedImageError

# Pages are sized from the photo at 150 dpi, so a 2,000 px photo is a ~34 cm page; viewers fit it
# to the screen anyway, and the photo keeps every pixel.
DPI = 150


class PdfError(Exception):
    pass


def _page(data: bytes) -> tuple[bytes, int, int, str]:
    """(JPEG bytes, width px, height px, PDF colour space) for one photo."""
    try:
        image = Image.open(io.BytesIO(data))
        image.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise PdfError(f"Can't read this page as an image: {exc}") from exc

    orientation = image.getexif().get(0x0112, 1)
    if image.format == "JPEG" and orientation in (1, None) and image.mode in ("RGB", "L"):
        return data, image.width, image.height, "/DeviceRGB" if image.mode == "RGB" else "/DeviceGray"

    image = ImageOps.exif_transpose(image).convert("RGB")
    out = io.BytesIO()
    image.save(out, "JPEG", quality=90)
    return out.getvalue(), image.width, image.height, "/DeviceRGB"


def images_to_pdf(pages: list[bytes]) -> bytes:
    """A PDF with one page per photo, in the order given."""
    if not pages:
        raise PdfError("A bill needs at least one page")
    prepared = [_page(p) for p in pages]

    objects: list[bytes] = []  # object n is objects[n - 1]

    def add(body: bytes) -> int:
        objects.append(body)
        return len(objects)

    catalog = add(b"")  # filled in once the page list is known
    pages_obj = add(b"")
    kids = []
    for i, (jpeg, width, height, colour) in enumerate(prepared):
        w_pt, h_pt = width * 72 / DPI, height * 72 / DPI
        image_obj = add(
            b"<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace %s /BitsPerComponent 8 "
            b"/Filter /DCTDecode /Length %d >>\nstream\n" % (width, height, colour.encode(), len(jpeg))
            + jpeg
            + b"\nendstream"
        )
        draw = b"q %.2f 0 0 %.2f 0 0 cm /Im%d Do Q" % (w_pt, h_pt, i)
        content_obj = add(b"<< /Length %d >>\nstream\n" % len(draw) + draw + b"\nendstream")
        kids.append(
            add(
                b"<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %.2f %.2f] /Contents %d 0 R "
                b"/Resources << /XObject << /Im%d %d 0 R >> >> >>"
                % (pages_obj, w_pt, h_pt, content_obj, i, image_obj)
            )
        )
    objects[catalog - 1] = b"<< /Type /Catalog /Pages %d 0 R >>" % pages_obj
    objects[pages_obj - 1] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (
        b" ".join(b"%d 0 R" % k for k in kids),
        len(kids),
    )

    out = io.BytesIO()
    out.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for n, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(b"%d 0 obj\n" % n + body + b"\nendobj\n")
    xref = out.tell()
    out.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1))
    for offset in offsets:
        out.write(b"%010d 00000 n \n" % offset)
    out.write(b"trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, catalog, xref))
    return out.getvalue()
