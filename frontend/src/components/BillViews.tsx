import type { ComponentType } from 'react'
import { Link } from 'react-router-dom'
import { AuthImage } from './AuthImage'
import { PagesBadge } from './PhotoViewer'
import { StatusBadge } from './StatusBadge'
import { IconGrid, IconViewList, IconViewSmall, IconViewTiles } from './icons'
import { PageTabs } from './ui'
import { billPages, formatMoney, unnamedBill } from '../lib/bill'
import { formatDateTime, formatQty } from '../lib/format'
import { LIST_VIEWS, type ListView } from '../lib/listView'
import { billNumber, inMatchedPart, MATCHED_PARTS, payLabel, type MatchedPart } from '../lib/matched'
import { STATUS_META } from '../lib/status'
import type { Delivery, PaymentApproval } from '../lib/types'

/** A matched bill's number, before its vendor (nothing until it's matched). */
export function BillNumber({ bill, className = 'mr-1.5' }: { bill: Pick<Delivery, 'id' | 'status'>; className?: string }) {
  const number = billNumber(bill)
  if (!number) return null
  return (
    <span className={`inline-block flex-shrink-0 text-[12px] font-semibold tabular-nums text-accent-ink bg-info-bg rounded-[7px] px-1.5 leading-[18px] ${className}`}>
      {number}
    </span>
  )
}

/** The bill's Pay ID in the payment sheet, as a small tag (none until it's added there). */
export function PayTag({ payment }: { payment?: PaymentApproval | null }) {
  if (!payment) return null
  return (
    <span className="flex-shrink-0 text-[11px] font-semibold tabular-nums text-success-text bg-success-bg rounded-full px-2 py-px leading-[18px] whitespace-nowrap">
      {payLabel(payment)}
    </span>
  )
}

/** The Matched tab's two parts, with how many bills are in each. */
export function MatchedTabs({ bills, value, onChange }: { bills: Delivery[] | null; value: MatchedPart; onChange: (part: MatchedPart) => void }) {
  return (
    <PageTabs
      tabs={MATCHED_PARTS.map((part) => ({ ...part, count: bills?.filter((b) => inMatchedPart(b, part.key)).length }))}
      value={value}
      onChange={onChange}
    />
  )
}

const VIEW_ICONS: Record<ListView, ComponentType<{ size?: number }>> = {
  list: IconViewList,
  large: IconGrid,
  tiles: IconViewTiles,
  small: IconViewSmall,
}

/** How many bills are listed, and the views to pick from. */
export function ListToolbar({ count, view, onChange }: { count?: number; view: ListView; onChange: (view: ListView) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] font-semibold text-ink-muted tabular-nums ml-1">
        {count === undefined ? '' : `${count} ${count === 1 ? 'bill' : 'bills'}`}
      </span>
      <div role="radiogroup" aria-label="View" className="glass rounded-full p-1 flex gap-0.5">
        {LIST_VIEWS.map(({ key, label }) => {
          const Icon = VIEW_ICONS[key]
          const active = key === view
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={label}
              title={label}
              onClick={() => onChange(key)}
              className={`w-10 h-8 rounded-full flex items-center justify-center transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                active ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Icon size={16} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** A bill in the views other than List (each list keeps its own cards for that one). */
export function BillViewItem({ view, bill, code, to, from }: {
  view: Exclude<ListView, 'list'>
  bill: Delivery
  /** The project's code, in lists across projects. */
  code?: string
  to: string
  /** Path the opened screen's back button should return to. */
  from?: string
}) {
  const unnamed = unnamedBill(bill.readingState)
  const vendor = bill.vendor || unnamed.vendor
  const item = [code, bill.item || unnamed.item].filter(Boolean).join(' · ')
  const amount = bill.totalAmount != null ? formatMoney(bill.totalAmount) : `Qty ${formatQty(bill.delivered)}`
  const status = STATUS_META[bill.status]
  const state = from ? { from } : undefined

  if (view === 'large')
    return (
      <Link to={to} state={state} className="glass rounded-card p-2 flex flex-col min-w-0">
        <span className="relative block w-full aspect-[4/3] rounded-[12px] bg-camera-bg overflow-hidden ring-1 ring-edge/70">
          {bill.photoUrl && <AuthImage src={bill.photoUrl} className="w-full h-full object-cover" />}
          <PagesBadge count={billPages(bill).length} />
        </span>
        <span className="block min-w-0 px-1 pt-2 pb-1">
          <span className="flex items-center min-w-0">
            <BillNumber bill={bill} />
            <span className="text-[14.5px] font-semibold truncate">{vendor}</span>
          </span>
          <span className="block text-[12.5px] text-ink-muted truncate mt-0.5">{item}</span>
          <span className="block text-[13px] font-semibold tabular-nums truncate mt-1">{amount}</span>
          <span className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <StatusBadge status={bill.status} />
            <PayTag payment={bill.payment} />
          </span>
        </span>
      </Link>
    )

  if (view === 'tiles')
    return (
      <Link to={to} state={state} className="glass rounded-card p-2 flex items-center gap-2 min-w-0">
        <span className="w-11 h-11 rounded-[10px] bg-camera-bg flex-shrink-0 overflow-hidden ring-1 ring-edge/70">
          {bill.photoUrl && <AuthImage src={bill.photoUrl} className="w-full h-full object-cover" />}
        </span>
        <span className="block min-w-0 flex-grow">
          <span className="block text-[13.5px] font-semibold truncate">{vendor}</span>
          <span className="block text-[12px] text-ink-muted tabular-nums truncate mt-px">{amount}</span>
          <span className="flex items-center mt-0.5 min-w-0">
            <BillNumber bill={bill} />
            <span className={`text-[12px] font-semibold truncate ${status.text}`}>{bill.payment?.payId ?? status.label}</span>
          </span>
        </span>
      </Link>
    )

  return (
    <Link to={to} state={state} title={`${item} · ${formatDateTime(bill.uploadedAt)}`} className="glass rounded-[14px] px-3 py-2.5 flex items-center gap-2 min-w-0">
      <BillNumber bill={bill} className="" />
      <span className="text-[14px] font-semibold truncate flex-grow">{vendor}</span>
      <span className="text-[12.5px] text-ink-muted tabular-nums whitespace-nowrap">{amount}</span>
      <span className={`text-[12px] font-semibold whitespace-nowrap ${status.text}`}>{bill.payment?.payId ?? status.label}</span>
    </Link>
  )
}
