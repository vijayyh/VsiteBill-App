"""bill_pdf: photos of a bill's pages -> one PDF for the Drive archive."""

import io

import pytest
from PIL import Image
from pypdf import PdfReader

from siteverify.bill_pdf import PdfError, images_to_pdf


def photo(fmt="JPEG", size=(30, 50), mode="RGB", exif_orientation=None):
    out = io.BytesIO()
    image = Image.new(mode, size, "white")
    kwargs = {}
    if exif_orientation:
        exif = Image.Exif()
        exif[0x0112] = exif_orientation
        kwargs["exif"] = exif.tobytes()
    image.save(out, fmt, **kwargs)
    return out.getvalue()


def test_jpegs_go_in_unchanged_one_page_each():
    pages = [photo(), photo(size=(50, 30))]
    pdf = PdfReader(io.BytesIO(images_to_pdf(pages)))
    assert len(pdf.pages) == 2
    assert [p.images[0].data for p in pdf.pages] == pages


def test_png_and_greyscale_pages_are_converted():
    pdf = PdfReader(io.BytesIO(images_to_pdf([photo("PNG"), photo(mode="L")])))
    assert len(pdf.pages) == 2


def test_a_photo_marked_as_rotated_is_turned_upright():
    # A 30x50 photo whose EXIF says "rotate 90°" is really 50 wide by 30 tall.
    pdf = PdfReader(io.BytesIO(images_to_pdf([photo(exif_orientation=6)])))
    box = pdf.pages[0].mediabox
    assert float(box.width) > float(box.height)


def test_not_an_image_or_no_pages_is_an_error():
    with pytest.raises(PdfError):
        images_to_pdf([b"not a photo"])
    with pytest.raises(PdfError):
        images_to_pdf([])
