// The payment form's bank boxes and TDS rates. Kept the same as native-app/src/lib/payment.ts.

export interface BankBoxes {
  accountName: string
  accountNumber: string
  ifsc: string
  bankName: string
  branch: string
}

/** What GET /api/deliveries/:id/payment answers. */
export interface PaymentDefaults {
  bank: BankBoxes
  /** Where the boxes came from: saved at this vendor's last approval, or read off this bill. */
  bankSource: 'remembered' | 'photo' | null
  /** The bank details on this bill's photo, if it shows any. */
  photoBank: BankBoxes | null
}

export const EMPTY_BANK: BankBoxes = { accountName: '', accountNumber: '', ifsc: '', bankName: '', branch: '' }

export const BANK_BOXES: { key: keyof BankBoxes; label: string; placeholder: string; wide?: boolean }[] = [
  { key: 'accountName', label: 'Account holder', placeholder: 'Name as at the bank', wide: true },
  { key: 'accountNumber', label: 'Account no.', placeholder: 'e.g. 000920100001768', wide: true },
  { key: 'ifsc', label: 'IFSC', placeholder: 'e.g. SBIN0001234' },
  { key: 'bankName', label: 'Bank', placeholder: 'e.g. Bank of India' },
  { key: 'branch', label: 'Branch', placeholder: 'e.g. Chembur', wide: true },
]

export function sameBank(a: BankBoxes, b: BankBoxes) {
  const norm = (s: string) => s.replace(/\s+/g, '').toUpperCase()
  return norm(a.accountNumber) === norm(b.accountNumber) && norm(a.ifsc) === norm(b.ifsc)
}

export function bankProblem(bank: BankBoxes): string | null {
  const number = bank.accountNumber.replace(/[\s-]/g, '')
  if (number && !/^[0-9A-Za-z]{6,20}$/.test(number)) return 'The account number should be 6 to 20 digits'
  const ifsc = bank.ifsc.replace(/\s/g, '').toUpperCase()
  if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return 'The IFSC should be 11 characters, like SBIN0001234 (the fifth is a zero)'
  return null
}

/** The usual TDS rates (India). TDS is worked out on the amount before GST. */
export const TDS_RATES: { rate: number; label: string; forWhat: string }[] = [
  { rate: 0.1, label: '0.1%', forWhat: 'Goods bought from a big supplier (over ₹50 lakh a year)' },
  { rate: 1, label: '1%', forWhat: 'Contractor who is a person or proprietor (labour, transport, work)' },
  { rate: 2, label: '2%', forWhat: 'Contractor that is a firm or company; machinery hire; technical services' },
  { rate: 10, label: '10%', forWhat: 'Professional fees; rent of land or a building' },
]

/** What's usual for each payment category, as a hint (never picked for you). */
export const TDS_HINTS: Record<string, string> = {
  Material: 'Usually none for materials. 0.1% only for a supplier you buy over ₹50 lakh a year from.',
  Labour: 'Usually 1% for a person or proprietor, 2% for a firm or company.',
  Transport: 'Usually 1% (person) or 2% (firm). None if the transporter gave their PAN and owns 10 trucks or fewer.',
  'Equipment hire': 'Usually 2% for hiring machinery or equipment.',
  Services: 'Usually 10% for professional fees, 2% for technical services.',
}

/** TDS in rupees at a rate, rounded to the rupee, on the amount before GST. */
export function tdsAt(rate: number, base: number) {
  return Math.round((base * rate) / 100)
}
