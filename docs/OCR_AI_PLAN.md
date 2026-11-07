# Better bill reading (OCR + AI) — plan, not started

_Discussed 2026-11-07. Nothing is built yet; the user will pick this up later._

## The problem

When a supervisor photographs a bill, the app fills the form from the photo. It often gets bills
wrong because bills vary a lot:

- different table layouts, no table at all, one or two columns, different headers per company;
- items listed in different ways ("goods", "particulars", sizes like "6×2", units CFT / M.T. / nos);
- **handwritten** items and amounts (on a printed form, or a fully handwritten challan);
- photos taken **sideways** (8 of 11 samples), bills over **two pages** (total only on page 2);
- different document types: GST tax invoice, **delivery challan** (quantities, no prices),
  internal **labour payment bill** (day-by-day hazri table);
- number formats like "1,84,176.27", "10,000/-", dates like "13/08/2026", "13-Aug-26", "6.06.26".

The user shared 11 sample bills (Irfan Water Pump ×2, ABS Navdeep Concrete, Mehta Trading 2 pages,
N S Traders ×2 handwritten, Shree Siddhi Vinayak Electrical, Vinayak Steel challan + invoice,
Sustaniq labour bill). They contain GST and bank details: **never commit them to this public repo**;
keep a test set on the laptop only.

## How reading works today

`backend/siteverify/ocr.py`: Google Vision (`DOCUMENT_TEXT_DETECTION`) turns the photo into words,
then ~1,100 lines of hand-written rules guess the vendor, table columns, items and totals. Vision
reads printed text well; **the rules are the weak part**: every new layout needs new rules, and
handwriting defeats them. Photos are shrunk to 2,000 px before upload (`compressImage.ts`), which is
tight for dense 27-item invoices. Each reading is saved in `ocr_scans` next to what the office
finally confirmed, which lets us measure accuracy.

## Agreed direction (the user's idea + one change)

**OCR first, then an AI model fills our exact fields; the photo goes to the AI only when needed.**

1. **Google Vision reads the photo** (as today) and reports how sure it is of each word.
2. **The AI gets the OCR text with its layout** (rows rebuilt from word positions, after turning
   sideways pages upright: plain OCR text loses the table columns) and returns our fields as JSON:
   vendor, GSTIN, bill no., date, PO; items (description, qty, unit, rate, amount); taxable,
   CGST/SGST/IGST, round-off, total; document type (invoice / challan / labour bill); and how sure
   it is of each. Instruction: only what is on the bill; leave a field empty rather than guess.
3. **Automatic checks:** qty × rate = amount; items add up to taxable; taxable + GST = total;
   every number the AI returns must appear in the OCR text; GSTIN check digit; Vision's word
   confidence.
4. **If checks fail or the words look handwritten** (Vision is much less sure of handwriting),
   **send the photo to the AI as well** so it reads those parts from the image.
   Key point agreed: a text-only AI cannot fix handwriting that OCR misread; it never sees it.
5. **Anything read from the image, or still not adding up, gets the orange "double-check" mark**
   so the office checks only those fields.

Why this way: printed bills cost very little (text-only call); exact characters (GSTIN, bill no.)
come from OCR, which is better at them; the image is used only for the hard cases; the math checks
catch AI mistakes. Google Vision + today's rules stay as the fallback if the AI is down or over its
limit.

## Other improvements discussed

- Turn sideways photos upright before reading; send a sharper copy for reading (more than 2,000 px
  for dense invoices).
- Phone app: Android's free on-device **document scanner** (Google ML Kit) to crop, straighten and
  remove glare automatically (needs a new APK).
- Read multi-page bills together (Mehta Trading: total only on page 2).
- Per-vendor memory by GSTIN: remember a vendor's layout and the office's corrections.
- Treat challans (no prices) and labour bills as their own document types.

## Choosing the AI provider (decision pending)

The app can make the provider a setting, so it can be switched later.

| | Claude Haiku 5.5 (Anthropic API) | Gemini (Google AI Studio API) |
|---|---|---|
| Cost | Pay per use: $0.10 / $0.50 per million tokens in / out (price list of 2026-10, recheck before use). Roughly $0.001 per printed bill, ~$0.002 per page with the photo; ~1,000 bills a month ≈ $1–2 | Free tier with daily limits; paid tier beyond that |
| Your data | Not used for training | **Free tier: Google may use it (incl. human review) to improve products**; paid tier: not |
| Account | Anthropic developer console (platform.claude.com) + prepaid credit, spending limit | Google account, key from aistudio.google.com |

Subscriptions don't cover API use: **Claude Pro** and **Google AI (Gemini) Pro** are for the
person using the chat apps; an app/server needs a separate API key and billing (Claude Pro gives no
API key; a Gemini API key is free to create for anyone, but that is the free tier with the privacy
terms above, Pro or not).

Suggestion given: use the free Gemini key only for the comparison test on the 11 samples (if the
user accepts sending those to Google); for daily use, Gemini paid tier or Claude Haiku (both cheap
at this volume; bills stay private).

## Next steps when we resume

1. User decides the provider(s) for the test; puts the key(s) in `backend/.env` themselves
   (`GEMINI_API_KEY=` and/or `ANTHROPIC_API_KEY=`), never in chat or git; add the names to
   `.env.example`.
2. Build a private test set from the 11 samples (and more), with the correct values, on the laptop
   only (outside the repo or git-ignored).
3. Score today's reader field by field on that set.
4. Prototype the OCR → AI → checks → photo-if-needed pipeline locally; compare Claude vs Gemini vs
   today on the same bills; show the user the before/after.
5. Only then wire it into the app (web + native form "double-check" marks already exist), with
   tests, behind a setting, and with the old reader as fallback. Ask roughly how many bills a month
   to size cost and free-tier limits.
