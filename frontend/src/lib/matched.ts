import type { Delivery, PaymentApproval } from './types'

// Same in the phone app (native-app/src/lib/matched.ts).

/** The two parts of the Matched tab: matched and still to be added to the payment sheet, and added to it. */
export type MatchedPart = 'todo' | 'sheet'

export const MATCHED_PARTS: { key: MatchedPart; label: string }[] = [
  { key: 'todo', label: 'Matched' },
  { key: 'sheet', label: 'Payment sheet' },
]

/** Whether a bill belongs in this part. "Add to payment sheet" on the bill moves it from one to the other. */
export function inMatchedPart(bill: Pick<Delivery, 'status' | 'payment'>, part: MatchedPart) {
  return bill.status === 'MATCHED' && (part === 'sheet') === !!bill.payment
}

export const EMPTY_PART: Record<MatchedPart, { title: string; body: string }> = {
  todo: { title: 'All done here', body: 'Every matched bill has been added to the payment sheet.' },
  sheet: { title: 'None in the payment sheet yet', body: 'A matched bill moves here once you add it to the payment sheet.' },
}

/** A matched bill's number ("#17"). It is the bill's own number, so it never changes and is the
 *  same in every list, on the website and in the phone app. Empty until the bill is matched. */
export function billNumber(bill: Pick<Delivery, 'id' | 'status'>) {
  return bill.status === 'MATCHED' ? `#${bill.id}` : ''
}

/** "PAY-0009", or "PAY-0009 · Paid" once the payment sheet says so. */
export function payLabel(payment: Pick<PaymentApproval, 'payId' | 'paidAt'>) {
  return payment.paidAt ? `${payment.payId} · Paid` : payment.payId
}
