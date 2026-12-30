import type { ReactNode } from 'react'
import { ReadMark, SectionLabel } from './BillParts'
import { IconChevronRight } from './icons'
import type { DetailLine } from '../lib/bill'

/**
 * What the bill says, in a few lines, on the supervisor's short form. Checking it is optional:
 * "Check or change" opens the boxes (`children`) under it.
 */
export function ReadDetails({
  lines,
  note,
  open,
  onToggle,
  children,
}: {
  lines: DetailLine[]
  /** Under the heading: how the lines came about, or why there are none. */
  note: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <SectionLabel title="Bill details" right={<span className="text-[13px] text-ink-muted">Optional</span>} />
        <div className="glass rounded-[18px] p-4">
          <div className="text-[13.5px] text-ink-muted leading-relaxed" aria-live="polite">
            {note}
          </div>
          {!open && lines.length > 0 && (
            <dl className="mt-3 flex flex-col gap-2">
              {lines.map(({ label, value, mark }) => (
                <div key={label} className="flex items-start justify-between gap-3 text-[14.5px] leading-snug">
                  <dt className="flex-shrink-0 text-ink-muted">{label}</dt>
                  <dd className="min-w-0 flex items-center justify-end gap-1.5 font-semibold text-right">
                    <span className="min-w-0 break-words line-clamp-2">{value}</span>
                    {mark !== 'read' && <ReadMark mark={mark} />}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls="bill-details"
            className="mt-2 -mb-2 py-2 flex items-center gap-1.5 text-[14px] font-semibold text-accent-ink outline-none rounded focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            {open ? 'Hide the details' : lines.length > 0 ? 'Check or change' : 'Type them in myself'}
            <span className={`transition-transform duration-200 ${open ? '-rotate-90' : 'rotate-90'}`}>
              <IconChevronRight size={15} stroke="var(--color-accent-ink)" />
            </span>
          </button>
        </div>
      </div>
      <div id="bill-details" hidden={!open} className={open ? 'flex flex-col gap-5' : ''}>
        {children}
      </div>
    </div>
  )
}
