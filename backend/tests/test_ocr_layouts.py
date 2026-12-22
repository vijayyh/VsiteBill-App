"""Bill layouts that were read wrongly from real photos (2026-10-17), rebuilt with made-up names and
numbers: a tagline taken for the vendor, values at the foot of a boxed header, a first row close
under the headings, item names cut at a centred heading, amounts on a photo taken at an angle,
charge lines without a quantity, and a table longer than the reader used to look."""

import pytest

from siteverify.ocr import LOW_CONFIDENCE, Line, Word, parse_page

from test_ocr import cell, page, rows, value


def read(app, *cells):
    with app.app_context():
        return parse_page(page(*cells))


# ── The vendor ──────────────────────────────────────────────────────────────────────────────────


def test_a_tagline_under_the_name_is_never_the_vendor(app):
    fields = read(
        app,
        cell(341, 50, "SHREE GANESH ELECTRICAL", h=22),
        cell(430, 90, "(We Supply the all type electrical Materials)", h=14),
        cell(343, 107, "Plot 4, Sahar road, Andheri east, Mumbai 400069", h=14),
        cell(352, 124, "Mob-0000000000 email id - sales@example.com", h=13),
        cell(530, 144, "TAX INVOICE", h=12),
        cell(74, 165, "BILL TO,", h=10),
        cell(74, 177, "KH Group", h=13),
    )
    assert value(fields, "vendor") == "SHREE GANESH ELECTRICAL"


def test_dealers_in_is_a_tagline_too(app):
    fields = read(
        app,
        cell(60, 30, "PATIL HARDWARE", h=26),
        cell(60, 70, "Dealers in Cement, Steel & Building Materials", h=16),
        cell(60, 120, "To, M/s KH Group", h=12),
    )
    assert value(fields, "vendor") == "PATIL HARDWARE"


def test_text_printed_up_the_margin_is_not_the_vendor(app):
    sideways = Line([Word("WHOLESALE TRADERS PVT LTD", 0.98, 1214, 40, 1235, 300)])
    fields = read(
        app,
        cell(341, 50, "SHREE GANESH ELECTRICAL", h=22),
        sideways,
        cell(343, 107, "Andheri east, Mumbai 400069", h=14),
        cell(74, 165, "BILL TO,", h=10),
    )
    assert value(fields, "vendor") == "SHREE GANESH ELECTRICAL"


def test_m_s_before_the_sellers_own_name_on_an_e_invoice(app):
    fields = read(
        app,
        cell(369, 30, "TAX INVOICE", h=9),
        cell(531, 28, "(ORIGINAL FOR RECIPIENT)", h=11),
        cell(120, 120, "Ack Date 13-Aug-26", h=10),
        cell(580, 150, "Invoice No.", h=8),
        cell(119, 156, "M/s.Sai Building Traders", h=10),
        cell(119, 170, "Shop No.6, Station Road", h=11),
        cell(581, 166, "1620/26-27", h=8),
        cell(117, 240, "Consignee (Ship to)", h=11),
        cell(115, 254, "KH Group (Andheri Site)", h=12),
        cell(300, 900, "This is a Computer Generated Invoice", h=9),
    )
    assert value(fields, "vendor") == "Sai Building Traders"
    assert value(fields, "invoiceNumber") == "1620/26-27"


def test_a_labour_bill_is_from_its_contractor(app):
    fields = read(
        app,
        cell(317, 40, "KH GROUP", h=26),
        cell(379, 80, "LABOUR PAYMENT BILL", h=17),
        cell(129, 105, "Bill No.: KH/LB/2026/001", h=19),
        cell(128, 140, "Labour Contractor: Ramesh Kumar", h=19),
        cell(127, 180, "Contact No.: +91 0000000000", h=16),
    )
    assert value(fields, "vendor") == "Ramesh Kumar"


# ── Bill number and date ────────────────────────────────────────────────────────────────────────


def test_values_at_the_foot_of_a_boxed_header(app):
    fields = read(
        app,
        cell(341, 50, "SHREE GANESH ELECTRICAL", h=22),
        cell(809, 197, "INVOICE NO-", h=8),
        cell(962, 199, "DATE:", h=8),
        cell(74, 209, "Floor 17, Orbit Tower, Lower Parel, Mumbai 400013.", h=13),
        cell(74, 245, "GSTIN NO:-27AAAAA0000A1Z5", h=12),
        cell(816, 248, "SG/0594", h=10),
        cell(945, 249, "12 June 2026", h=7),
    )
    assert value(fields, "invoiceNumber") == "SG/0594"
    assert value(fields, "billDate") == "2026-06-12"


def test_a_date_under_its_label_beside_another_number(app):
    fields = read(
        app,
        cell(119, 156, "M/s.Sai Building Traders", h=10),
        cell(580, 150, "Invoice No.", h=8),
        cell(660, 150, "e-Way Bill No.", h=11),
        cell(728, 150, "Dated", h=11),
        cell(581, 166, "1620/26-27", h=8),
        cell(661, 166, "282264874489", h=10),
        cell(745, 166, "12-Aug-26", h=10),
    )
    assert value(fields, "billDate") == "2026-08-12"


# ── The goods table ─────────────────────────────────────────────────────────────────────────────

HEADINGS = (
    cell(85, 306, "Sr.No.", h=9),
    cell(284, 306, "DESCRIPTION OF MATERIAL", h=10),
    cell(601, 307, "SAC CODE", h=9),
    cell(681, 307, "UNIT", h=9),
    cell(750, 305, "QTY", h=13),
    cell(829, 307, "RATE", h=8),
    cell(955, 307, "AMOUNT", h=8),
)


def goods_row(y, serial, name, unit, qty, rate, amount, rise=0):
    """A row as printed: serial and name on the left; the numbers on the right `rise` higher (a
    photo taken at an angle)."""
    return (
        cell(98, y + 1, serial, h=8),
        cell(136, y - 3, name, h=14),
        cell(609, y + 1, "995461", h=8),
        cell(685, y + 1 - rise, unit, h=8),
        cell(748, y - rise, qty, h=8),
        cell(827, y - rise, rate, h=8),
        cell(960, y - rise, amount, h=8),
    )


def test_a_first_row_close_under_the_headings_and_names_from_the_columns_left_edge(app):
    fields = read(
        app,
        *HEADINGS,
        *goods_row(322, "1", "Polycab 4 Sqmm 4 Core Cable", "Mtr", "100.00", "272.00", "27200.00"),
        *goods_row(338, "2", "32 Amp male Top", "Nos", "2.00", "255.00", "510.00"),
        *goods_row(354, "3", "16 Amp Socket", "Nos", "4.00", "35.00", "140.00"),
        cell(65, 375, "TOTAL OF AMOUNT", h=13),
        cell(963, 373, "27850.00", h=10),
    )
    assert rows(fields) == [
        {"description": "Polycab 4 Sqmm 4 Core Cable", "quantity": 100, "unit": "Mtr", "rate": 272, "amount": 27200},
        {"description": "32 Amp male Top", "quantity": 2, "unit": "Nos", "rate": 255, "amount": 510},
        {"description": "16 Amp Socket", "quantity": 4, "unit": "Nos", "rate": 35, "amount": 140},
    ]
    assert value(fields, "taxableAmount") == 27850


def test_amounts_on_a_photo_taken_at_an_angle(app):
    # Each row's right side sits 3 px higher than the one before: the foot of the table tilts
    # ~1.3% while the heading row is level. The GST lines below keep that tilt.
    table = [
        *goods_row(400, "1", "Cement OPC 53", "Bags", "10.00", "250.00", "2500.00", rise=0),
        *goods_row(416, "2", "Sand", "Brass", "1.00", "2500.00", "2500.00", rise=3),
        *goods_row(432, "3", "Steel 12mm", "Kg", "50.00", "50.00", "2500.00", rise=6),
        *goods_row(448, "4", "Binding Wire", "Kg", "25.00", "100.00", "2500.00", rise=9),
    ]
    fields = read(
        app,
        *HEADINGS,
        *table,
        cell(65, 470, "TOTAL OF AMOUNT", h=13),
        cell(963, 459, "10000.00", h=10),
        cell(65, 487, "9% SGST Tax", h=11),
        cell(967, 476, "900.00", h=9),
        cell(65, 504, "9% CGST Tax", h=11),
        cell(968, 493, "900.00", h=10),
        cell(964, 509, "11800 00", h=10),
    )
    assert value(fields, "taxableAmount") == 10000
    assert value(fields, "sgst") == 900
    assert value(fields, "cgst") == 900
    assert value(fields, "totalAmount") == 11800


E_INVOICE_HEADINGS = (
    cell(107, 300, "SI No", h=9),
    cell(255, 300, "Description of Goods", h=10),
    cell(471, 300, "HSN/SAC", h=8),
    cell(583, 300, "Quantity", h=10),
    cell(661, 300, "Rate", h=8),
    cell(713, 300, "per", h=9),
    cell(803, 300, "Amount", h=9),
)


def test_charge_lines_without_a_quantity_are_rows_of_their_own(app):
    fields = read(
        app,
        *E_INVOICE_HEADINGS,
        cell(109, 330, "1 Cable Black Plastic", h=9),
        cell(470, 331, "39269099", h=10),
        cell(590, 331, "20.00 kg", h=10),
        cell(663, 332, "150.00 kg", h=8),
        cell(813, 333, "3,000.00", h=9),
        cell(107, 345, "2 Transport Charges", h=11),
        cell(470, 346, "996791", h=8),
        cell(826, 348, "100.00", h=9),
        cell(108, 360, "3 PUDDLE FLANGE 4\"", h=9),
        cell(469, 360, "73079990", h=9),
        cell(590, 360, "5.00 nos", h=9),
        cell(650, 360, "2,700.00 nos", h=10),
        cell(805, 361, "13,500.00", h=10),
        cell(108, 376, "Round Off", h=9),
        cell(830, 377, "0.40", h=9),
        cell(795, 400, "16,600.40", h=9),
    )
    assert rows(fields) == [
        {"description": "Cable Black Plastic", "quantity": 20, "unit": "kg", "rate": 150, "amount": 3000},
        {"description": "Transport Charges", "quantity": None, "unit": None, "rate": None, "amount": 100},
        {"description": 'PUDDLE FLANGE 4"', "quantity": 5, "unit": "nos", "rate": 2700, "amount": 13500},
    ]
    assert value(fields, "delivered") == 25  # a charge line has nothing to count


def test_the_total_line_lined_up_with_the_last_item_is_not_a_row(app):
    # On a curved photo the table's total amount can sit level with the last item's name, so it
    # looked like a charge line of its own; its amount is what the rows above add up to.
    fields = read(
        app,
        *E_INVOICE_HEADINGS,
        cell(109, 330, "1 Cable Black Plastic", h=9),
        cell(590, 331, "20.00 kg", h=10),
        cell(663, 332, "150.00 kg", h=8),
        cell(813, 333, "3,000.00", h=9),
        cell(108, 345, "2 PUDDLE FLANGE 4\"", h=9),
        cell(590, 345, "5.00 nos", h=9),
        cell(650, 345, "2,700.00 nos", h=10),
        cell(805, 346, "13,500.00", h=10),
        cell(108, 362, "Loading and Unloading", h=9),
        cell(805, 362, "16,500.00", h=10),
        cell(108, 380, "TOTAL OF AMOUNT", h=9),
    )
    assert [r["description"] for r in rows(fields)] == ["Cable Black Plastic", 'PUDDLE FLANGE 4"']


def test_a_long_table_is_read_to_its_last_row(app):
    table = []
    for i in range(30):
        y = 330 + 16 * i
        table += [
            cell(109, y, f"{i + 1} Item number {i + 1}", h=9),
            cell(590, y, "2.00 nos", h=10),
            cell(663, y, "10.00 nos", h=8),
            cell(820, y, "20.00", h=9),
        ]
    fields = read(app, *E_INVOICE_HEADINGS, *table)
    found = rows(fields)
    assert len(found) == 30
    assert found[-1] == {"description": "Item number 30", "quantity": 2, "unit": "nos", "rate": 10, "amount": 20}
    assert value(fields, "delivered") == 60


# ── GST lines inside the goods table (2026-12-07) ───────────────────────────────────────────────
# A Tally e-invoice for tiles: "Output CGST @ 9%" / "SGST" / "Round Off" printed inside the table
# under the item and above its Total row, and the item's quantity printed twice. The GST lines were
# read as a second item and the Total row (GST included) as the taxable amount.


def tally_invoice(*extra):
    return (
        *E_INVOICE_HEADINGS,
        cell(109, 330, "1 Vitrified Tile 600x600 Matt", h=9),
        cell(470, 331, "690790", h=9),
        cell(590, 331, "40 pc", h=10),
        cell(663, 332, "1,000.25", h=9),
        cell(713, 332, "pc", h=9),
        cell(805, 333, "40,010.00", h=10),
        cell(128, 345, "Batch : A", h=9),
        cell(590, 346, "40 pc", h=10),
        cell(160, 380, "Output CGST @ 9% - BHW", h=9),
        cell(813, 380, "3,600.90", h=9),
        cell(160, 395, "Output SGST @ 9% - BHW", h=9),
        cell(813, 395, "3,600.90", h=9),
        cell(160, 410, "Round Off (Sale) - BHW", h=9),
        cell(830, 410, "0.20", h=9),
        *extra,
        cell(400, 440, "Total", h=10),
        cell(590, 440, "40 pc", h=10),
        cell(800, 440, "₹ 47,212.00", h=10),
    )


def test_gst_lines_inside_the_goods_table_are_taxes_not_items(app):
    fields = read(app, *tally_invoice())
    assert rows(fields) == [
        {"description": "Vitrified Tile 600x600 Matt Batch : A", "quantity": 40, "unit": "pc", "rate": 1000.25, "amount": 40010},
    ]
    assert value(fields, "delivered") == 40  # the quantity printed twice is counted once
    assert value(fields, "taxableAmount") == 40010  # what the items add up to, not the Total row
    assert value(fields, "cgst") == 3600.9
    assert value(fields, "sgst") == 3600.9
    assert value(fields, "totalAmount") == 47212  # the Total row, after GST and rounding
    # Read separately and adding up (within the rounding off): nothing asks to be checked.
    assert all(fields[k]["confidence"] >= 0.85 for k in ("taxableAmount", "cgst", "sgst", "totalAmount"))


def test_a_number_under_qty_on_a_gst_line_is_not_an_item(app):
    # "9 %" printed so that the 9 falls in the Quantity column.
    fields = read(
        app,
        *E_INVOICE_HEADINGS,
        cell(109, 330, "1 Floor Tile Adhesive 20kg", h=9),
        cell(590, 331, "25 bag", h=10),
        cell(663, 332, "400.00", h=9),
        cell(805, 333, "10,000.00", h=10),
        cell(160, 360, "Add : IGST", h=9),
        cell(592, 360, "18 %", h=9),
        cell(805, 360, "1,800.00", h=9),
        cell(400, 390, "Total", h=10),
        cell(800, 390, "11,800.00", h=10),
    )
    assert [r["description"] for r in rows(fields)] == ["Floor Tile Adhesive 20kg"]
    assert value(fields, "delivered") == 25
    assert value(fields, "taxableAmount") == 10000
    assert value(fields, "igst") == 1800
    assert value(fields, "totalAmount") == 11800


def test_central_and_state_gst_written_out_are_read_too(app):
    fields = read(
        app,
        *E_INVOICE_HEADINGS,
        cell(109, 330, "1 Wall Putty 40kg", h=9),
        cell(590, 331, "10 bag", h=10),
        cell(663, 332, "500.00", h=9),
        cell(805, 333, "5,000.00", h=10),
        cell(160, 360, "Central GST @ 9%", h=9),
        cell(813, 360, "450.00", h=9),
        cell(160, 375, "State GST @ 9%", h=9),
        cell(813, 375, "450.00", h=9),
        cell(400, 400, "Total", h=10),
        cell(800, 400, "5,900.00", h=10),
    )
    assert len(rows(fields)) == 1
    assert (value(fields, "cgst"), value(fields, "sgst")) == (450, 450)
    assert (value(fields, "taxableAmount"), value(fields, "totalAmount")) == (5000, 5900)


def test_two_items_with_the_same_quantity_on_a_challan_stay_two_items(app):
    # No rates or amounts (a delivery challan): equal quantities one under the other are two items.
    fields = read(
        app,
        *E_INVOICE_HEADINGS,
        cell(109, 330, "1 OPC 53 Grade Cement", h=9),
        cell(590, 331, "50 bags", h=10),
        cell(109, 345, "2 PPC Cement", h=9),
        cell(590, 346, "50 bags", h=10),
    )
    assert [r["description"] for r in rows(fields)] == ["OPC 53 Grade Cement", "PPC Cement"]
    assert value(fields, "delivered") == 100


# ── A tilted e-invoice with a centred, two-line Description heading (2026-12-07) ────────────────
# Mehta Trading's bill: the buyer's "State Name : Maharashtra" line sits just above the table, the
# "Description of / Goods and Services" heading is centred over a wide column, and the photo leans so
# each row starts a little further left. Names lost their first words ("Pvc Pipe" for "25mm Black
# Pvc Pipe"), the heading's second line joined the first item, "Hsn @18%" stayed on the charge
# lines, and a CGST amount read as "3.996.20" was lost.


def leaning_invoice(*extra):
    def row(i, serial, name, qty="", rate="", amount=""):
        y, x = 840 + 25 * i, 92 - 4 * i  # each row a little further left
        cells = [cell(x, y, serial, h=15), cell(x + 22, y, name, h=15)]
        if qty:
            cells += [cell(885, y, qty, h=15), cell(1008, y, rate, h=15)]
        return cells + [cell(1280, y, amount, h=15)]

    return (
        cell(91, 756, "State Name : Maharashtra , Code : 27", h=17),
        cell(89, 778, "SI", h=14),
        cell(88, 800, "No.", h=13),
        cell(333, 778, "Description of", h=17),
        cell(306, 800, "Goods and Services", h=16),
        cell(700, 776, "HSN/SAC", h=15),
        cell(816, 776, "GST", h=15),
        cell(816, 800, "Rate", h=12),
        cell(890, 777, "Quantity", h=15),
        cell(1022, 776, "Rate", h=14),
        cell(1110, 776, "per", h=15),
        cell(1262, 777, "Amount", h=14),
        *row(0, "1", "PUDDLE FLANGE", "6.00 nos", "1,100.00", "6,600.00"),
        *row(1, "2", "Transport Charges Hsn @18%", amount="300.00"),
        *row(2, "3", "25mm Black Pvc Pipe 10'", "100.00 nos", "35.00", "3,500.00"),
        *row(3, "4", "7 Cutting Wheel", "50.00 nos", "60.00", "3,000.00"),
        *row(4, "5", "Transport Charges Hsn @18%", amount="250.00"),
        cell(1277, 975, "13,650.00", h=15),
        cell(516, 1000, "Output CGST", h=15),
        cell(1294, 1000, "1.228.50", h=15),
        cell(516, 1025, "Output SGST", h=15),
        cell(1294, 1025, "1,228.50", h=15),
        *extra,
        cell(628, 1060, "Total", h=15),
        cell(1278, 1060, "16,107.00", h=15),
    )


def test_names_on_a_leaning_e_invoice_start_after_their_serial_number(app):
    fields = read(app, *leaning_invoice())
    assert [(r["description"], r["quantity"], r["amount"]) for r in rows(fields)] == [
        ("PUDDLE FLANGE", 6, 6600),
        ("Transport Charges", None, 300),  # "Hsn @18%" is the tax code, not the name
        ("25mm Black Pvc Pipe 10'", 100, 3500),
        ("7 Cutting Wheel", 50, 3000),  # serial 4, then a name that starts with a number
        ("Transport Charges", None, 250),
    ]
    assert value(fields, "delivered") == 156
    assert value(fields, "cgst") == 1228.5  # "1.228.50": a comma misread as a dot
    assert value(fields, "sgst") == 1228.5
    assert value(fields, "taxableAmount") == 13650
    assert value(fields, "totalAmount") == 16107


def test_two_amounts_read_as_one_word_are_not_one_big_amount():
    from siteverify.ocr import _money

    assert _money("3.996.20") == 3996.2
    assert _money("R315.182.066.12") is None
    assert _money("12.05.2026") is None


# ── A summary under the right-hand columns (2026-12-23) ─────────────────────────────────────────


def summary_invoice(total="12980.00", label="Total", x=450, rise=0.0, taxable="Taxable Amount"):
    """The amounts one under the other below the Rate and Amount columns, ending in a plain "Total"."""
    placed = [
        (45, 45, "TEST SUPPLIERS LTD"),
        (45, 255, "Sl"),
        (85, 255, "Description of Goods"),
        (380, 255, "Qty"),
        (465, 255, "Unit"),
        (540, 255, "Rate"),
        (630, 255, "Amount"),
    ]
    items = [("1", "Cement OPC 53 Grade", "20", "Bags", "400.00", "8000.00"), ("2", "Floor Tiles 600x600", "50", "Pcs", "60.00", "3000.00")]
    for i, item in enumerate(items):
        placed += [(cx, 295 + 40 * i, text) for cx, text in zip((45, 85, 380, 465, 540, 630), item)]
    summary = [(taxable, "11000.00"), ("CGST 9%", "990.00"), ("SGST 9%", "990.00"), (label, total)]
    for i, (name, amount) in enumerate(summary):
        placed += [(x, 385 + 35 * i, name), (630, 385 + 35 * i, amount)]
    return [cell(cx, y + rise * cx, text) for cx, y, text in placed]


def amounts(fields):
    return [value(fields, k) for k in ("taxableAmount", "cgst", "sgst", "igst", "totalAmount")]


@pytest.mark.parametrize(
    "layout",
    [{}, {"label": "Grand Total"}, {"label": "Total Amount"}, {"x": 400}, {"x": 85}, {"rise": 0.03}, {"rise": -0.03}, {"taxable": "Sub Total"}],
)
def test_a_summary_under_the_amount_column_gives_the_total_with_gst(app, layout):
    fields = read(app, *summary_invoice(**layout))
    assert amounts(fields) == [11000, 990, 990, None, 12980]
    assert [(r["description"], r["quantity"], r["amount"]) for r in rows(fields)] == [
        ("Cement OPC 53 Grade", 20, 8000),
        ("Floor Tiles 600x600", 50, 3000),
    ]


def test_a_summary_that_does_not_add_up_is_marked_for_checking(app):
    fields = read(app, *summary_invoice(total="19280.00"))
    assert fields["totalAmount"]["confidence"] < LOW_CONFIDENCE
    assert fields["taxableAmount"]["confidence"] < LOW_CONFIDENCE
