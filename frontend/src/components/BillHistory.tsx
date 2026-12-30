import { useState } from 'react'
import { IconBill, IconCamera, IconCheck, IconChevronRight, IconPencil } from './icons'
import { changeLabel, changeValue } from '../lib/bill'
import { formatDateTime } from '../lib/format'
import type { Role } from '../lib/session'
import type { BillChange, BillHistoryEntry } from '../lib/types'

const ROLE_LABEL: Record<Role, string> = { supervisor: 'Supervisor', accountant: 'Office', admin: 'Admin' }

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

function summary(entry: BillHistoryEntry, readLater: boolean) {
  const n = entry.changes.length
  if (entry.action === 'payment') return `Approved for payment · ${entry.changes[0]?.to ?? ''} added to the payment sheet`
  if (entry.action === 'edited') return `Changed ${count(n, 'value', 'values')}`
  if (entry.action === 'read') return `Photo read after the bill arrived${n > 0 ? ` · ${count(n, 'value', 'values')} typed differently` : ''}`
  if (!entry.fromReading) return readLater ? 'Sent before the photo was read' : 'Sent · typed in by hand'
  if (n === 0) return 'Sent · kept everything as the photo read it'
  return `Sent · changed ${count(n, 'value', 'values')} from what the photo read`
}

function ChangeLine({ change }: { change: BillChange }) {
  const label = changeLabel(change.field)
  const from = changeValue(change.field, change.from)
  const to = changeValue(change.field, change.to)
  const wholeRow = /^items\.\d+$/.test(change.field)
  return (
    <li className="rounded-[10px] bg-card/60 ring-1 ring-card px-2.5 py-1.5 text-[13px] leading-snug">
      <div className="text-[12px] font-semibold text-label">
        {wholeRow ? `${label} ${change.from === null ? 'added' : 'removed'}` : label}
      </div>
      <div className="break-words">
        {wholeRow ? (
          <span className={change.from === null ? 'font-semibold' : 'text-ink-muted line-through'}>
            {change.from === null ? to : from}
          </span>
        ) : (
          <>
            <span className="text-ink-muted line-through">{from}</span>
            <span className="text-ink-faint mx-1.5">→</span>
            <span className="font-semibold">{to}</span>
          </>
        )}
      </div>
    </li>
  )
}

/**
 * Who sent the bill and every save since, newest first, with each value from → to: what the
 * supervisor changed from the photo reading, and what the office changed after. For the office
 * and admins (the API doesn't show it to supervisors).
 *
 * It is a button that opens and closes, closed to begin with: a long history (a 26-item bill can
 * have dozens of lines) otherwise pushes everything under it far down the screen.
 */
export function BillHistory({ history }: { history: BillHistoryEntry[] | undefined }) {
  const [open, setOpen] = useState(false)
  const changes = history?.reduce((total, entry) => total + entry.changes.length, 0) ?? 0
  const saves = history?.length ?? 0
  const note =
    history === undefined
      ? 'Loading…'
      : saves === 0
        ? 'Nothing recorded'
        : `${count(saves, 'save', 'saves')} · ${count(changes, 'change', 'changes')}`
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="bill-history"
        className="w-full glass rounded-[18px] px-4 py-3 flex items-center justify-between gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <span className="min-w-0">
          <span className="block text-[16px] font-semibold leading-[1.25]">History</span>
          <span className="block text-[13px] text-ink-muted mt-0.5 truncate">Who changed what · {note}</span>
        </span>
        <span className="flex-shrink-0 flex items-center gap-1.5 text-[13.5px] font-semibold text-accent-ink">
          {open ? 'Hide' : 'Show'}
          <span className={`transition-transform duration-200 ${open ? '-rotate-90' : 'rotate-90'}`}>
            <IconChevronRight size={16} stroke="var(--color-accent-ink)" />
          </span>
        </span>
      </button>
      <div id="bill-history" hidden={!open} className="glass rounded-[18px] p-3 flex flex-col gap-3.5 mt-2">
        {history === undefined && <div className="text-[13.5px] text-ink-muted">Loading…</div>}
        {history?.length === 0 && (
          <div className="text-[13.5px] text-ink-muted leading-relaxed">
            Nothing recorded: this bill was sent before changes were tracked.
          </div>
        )}
        {history?.map((entry) => {
          const Icon =
            entry.action === 'payment' ? IconCheck : entry.action === 'edited' ? IconPencil : entry.fromReading ? IconCamera : IconBill
          return (
            <div key={entry.id} className="flex gap-2.5">
              <span className="w-7 h-7 rounded-full bg-info-bg flex items-center justify-center flex-shrink-0">
                <Icon size={13} stroke="var(--color-accent-ink)" />
              </span>
              <div className="min-w-0 flex-grow">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-[14px] font-semibold truncate">
                    {entry.action === 'read' ? 'SiteVerify' : entry.by.name}
                    <span className="font-semibold text-ink-muted"> · {entry.action === 'read' ? 'Automatic' : ROLE_LABEL[entry.by.role]}</span>
                  </div>
                  <div className="text-[12px] text-ink-faint flex-shrink-0">{formatDateTime(entry.at)}</div>
                </div>
                <div className="text-[13px] text-ink-muted mt-px">{summary(entry, history.some((e) => e.action === 'read'))}</div>
                {entry.action !== 'payment' && entry.changes.length > 0 && (
                  <ul className="mt-2 flex flex-col gap-1.5">
                    {entry.changes.map((change, i) => (
                      <ChangeLine key={i} change={change} />
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
