import { Link } from 'react-router-dom'
import { AuthImage } from './AuthImage'
import { PriorityTag, ServiceTag } from './BillSummary'
import { BillNumber, PayTag } from './BillViews'
import { StatusBadge } from './StatusBadge'
import { IconCloud } from './icons'
import { unnamedBill } from '../lib/bill'
import { formatDateTime, formatQty } from '../lib/format'
import type { AdminDelivery } from '../lib/types'

/** Compact glass row for a bill in cross-project lists. */
export function BillRow({ bill, to, showThumb = false, showUploader = false, numbered = false, from }: {
  bill: AdminDelivery
  to: string
  showThumb?: boolean
  showUploader?: boolean
  /** Show a matched bill's number and its Pay ID in the payment sheet. */
  numbered?: boolean
  /** Path the opened screen's back button should return to. */
  from?: string
}) {
  const mismatch = bill.ordered != null && bill.delivered != null && bill.ordered !== bill.delivered
  const unnamed = unnamedBill(bill.readingState)
  return (
    <Link to={to} state={from ? { from } : undefined} className="glass rounded-card flex items-center gap-3 p-2.5 pr-3.5">
      {showThumb && (
        <span className="w-[52px] h-[52px] rounded-[12px] bg-camera-bg flex-shrink-0 overflow-hidden ring-1 ring-edge/70">
          {bill.photoUrl && <AuthImage src={bill.photoUrl} className="w-full h-full object-cover" />}
        </span>
      )}
      <div className={`flex-grow min-w-0 ${showThumb ? '' : 'pl-1'}`}>
        <div className="text-[14.5px] font-semibold truncate">
          {numbered && <BillNumber bill={bill} />}
          {bill.vendor || unnamed.vendor}
        </div>
        <div className="text-[12.5px] text-ink-muted truncate mt-px">
          {bill.project.code} · {bill.item || unnamed.item}
        </div>
        <div className="flex items-center gap-1.5 text-[12px] text-ink-faint mt-0.5">
          <span className="truncate">
            {showUploader && bill.uploadedBy ? `${bill.uploadedBy} · ` : ''}
            {formatDateTime(bill.uploadedAt)}
          </span>
          {bill.driveFileId && <IconCloud size={11} stroke="var(--color-success-text)" />}
        </div>
        {(bill.billType === 'service' || bill.paymentPriority || (numbered && bill.payment)) && (
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <ServiceTag billType={bill.billType} />
            <PriorityTag priority={bill.paymentPriority} />
            {numbered && <PayTag payment={bill.payment} />}
          </div>
        )}
      </div>
      <div className="flex flex-col items-end gap-1 flex-shrink-0">
        <StatusBadge status={bill.status} />
        <span className={`text-[12px] font-semibold ${mismatch ? 'text-warning-text' : 'text-ink-muted'}`}>
          Qty {formatQty(bill.delivered)}
          {bill.ordered != null ? ` / ${formatQty(bill.ordered)}` : ''}
        </span>
      </div>
    </Link>
  )
}
