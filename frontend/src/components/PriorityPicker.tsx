import { PRIORITIES, PRIORITY_META } from '../lib/payments'
import type { PaymentPriority } from '../lib/types'

/**
 * How soon the bill should be paid: Urgent, This week, This month or Later, as four buttons in a
 * 2 × 2 grid. The supervisor picks one before sending; the office can change it.
 */
export function PriorityPicker({
  value,
  onChange,
  disabled = false,
  invalid = false,
}: {
  value: PaymentPriority | null
  onChange: (priority: PaymentPriority) => void
  disabled?: boolean
  /** Nothing picked yet when it's needed: outline the choices. */
  invalid?: boolean
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Payment priority"
      className={`grid grid-cols-2 gap-2 rounded-[20px] ${invalid ? 'outline-2 outline-warning-text/70 outline-offset-4' : ''}`}
    >
      {PRIORITIES.map((priority) => {
        const meta = PRIORITY_META[priority]
        const active = priority === value
        return (
          <button
            key={priority}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => !active && onChange(priority)}
            className={`rounded-[16px] px-3.5 py-2.5 text-left ring-1 transition-colors disabled:opacity-60 outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
              active ? `${meta.bg} ${meta.text} ring-current` : 'glass text-ink ring-transparent'
            }`}
          >
            <span className="flex items-center gap-2 text-[15px] font-semibold leading-tight whitespace-nowrap">
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${meta.dot}`} />
              {meta.label}
            </span>
            <span className={`block text-[12.5px] mt-0.5 pl-4 ${active ? '' : 'text-ink-muted'}`}>{meta.hint}</span>
          </button>
        )
      })}
    </div>
  )
}
