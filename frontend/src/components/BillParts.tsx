import { useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { IconBill, IconCamera, IconCheck, IconAlertTriangle, IconClose, IconPencil, IconPlus, IconUsers } from './icons'
import {
  AMOUNT_FIELDS,
  BILL_TYPE_META,
  amountsCheck,
  changedKeys,
  emptyRow,
  formatMoney,
  isEmptyRow,
  itemsTotalCheck,
  numberOnly,
  rowCheck,
  rowWasEdited,
  sharedUnit,
  totalQuantity,
  type AmountKey,
  type Amounts,
  type ItemRow,
  type Mark,
  type RowKey,
} from '../lib/bill'
import { formatQty } from '../lib/format'
import type { BillType } from '../lib/types'

/** The mark beside a value's label (it doesn't change the label's height). */
export function ReadMark({ mark }: { mark?: Mark }) {
  if (mark === 'edited') {
    return (
      <span
        className="-my-[3px] flex items-center gap-1 text-[9.5px] font-semibold text-accent-ink bg-info-bg rounded-full px-2 py-[3px]"
        title="Changed from what the photo read or what was saved"
      >
        <IconPencil size={9} stroke="var(--color-accent-ink)" strokeWidth={2.6} />
        EDITED
      </span>
    )
  }
  if (mark === 'check') {
    return (
      <span className="-my-[3px] text-[9.5px] font-semibold text-warning-text bg-warning-bg rounded-full px-2 py-[3px]" title="Unclear on the photo">
        CHECK
      </span>
    )
  }
  if (mark === 'read') {
    return (
      <span className="-my-[3px] w-[20px] h-[20px] rounded-full bg-info-bg flex items-center justify-center" title="Filled in from the photo">
        <IconCamera size={11} stroke="var(--color-accent-ink)" />
      </span>
    )
  }
  return null
}

/** A field's label with its mark after it. */
export function MarkedLabel({ label, mark }: { label: string; mark?: Mark }) {
  return (
    <>
      {label}
      <ReadMark mark={mark} />
    </>
  )
}

/** Small caps heading over a group of fields, with an optional note at its right. */
export function SectionLabel({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-2 mb-2.5 mx-1">
      <div className="text-[18px] font-semibold text-ink-muted leading-[1.25]">{title}</div>
      {right}
    </div>
  )
}

/** Shown under a number box when something other than a number was typed (and dropped). */
export function NumbersOnly({ className = '' }: { className?: string }) {
  return (
    <div role="alert" className={`text-[12px] font-semibold text-warning-text mt-1 ${className}`}>
      Numbers only
    </div>
  )
}

const smallInput =
  'w-full rounded-[12px] glass-strong px-3 py-2.5 text-[15px] text-ink placeholder:text-ink-faint outline-solid outline-0 outline-transparent focus:outline-2 focus:outline-accent/40'
const warnOutline = 'outline-2 outline-warning-text/70'

/**
 * A box for a number: anything that isn't a digit or the one decimal point is dropped as it's
 * typed or pasted, with a short "Numbers only" under the box when that happens.
 */
export function NumberInput({
  value,
  onChange,
  className = '',
  hintClassName = '',
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string
  onChange: (value: string) => void
  hintClassName?: string
}) {
  const [rejected, setRejected] = useState(false)
  return (
    <>
      <input
        {...input}
        inputMode="decimal"
        value={value}
        onChange={(e) => {
          const typed = numberOnly(e.target.value)
          setRejected(typed.rejected)
          onChange(typed.value)
        }}
        onBlur={() => setRejected(false)}
        className={`${className} ${rejected ? warnOutline : ''}`}
      />
      {rejected && <NumbersOnly className={hintClassName} />}
    </>
  )
}

function SmallField({
  id,
  label,
  value,
  onChange,
  numeric = false,
  mark,
  invalid = false,
  wide = false,
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  numeric?: boolean
  mark?: Mark
  invalid?: boolean
  /** Takes both columns of its grid. */
  wide?: boolean
}) {
  const className = `${smallInput} ${invalid ? warnOutline : ''}`
  return (
    <div className={`min-w-0 ${wide ? 'col-span-2' : ''}`}>
      <label
        htmlFor={id}
        className="min-w-0 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] font-semibold text-label mb-1 ml-2 min-h-[16px]"
      >
        <span className="whitespace-nowrap">{label}</span>
        <ReadMark mark={mark} />
      </label>
      {numeric ? (
        <NumberInput id={id} {...input} value={value} onChange={onChange} className={className} hintClassName="ml-2" />
      ) : (
        <input id={id} {...input} value={value} onChange={(e) => onChange(e.target.value)} className={className} />
      )}
    </div>
  )
}

/** One line saying whether a sum on the bill works out: green with a tick, or amber with what's off. */
function CheckLine({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <div
      role="status"
      className={`flex items-center justify-center gap-1.5 text-[12px] font-semibold rounded-full py-1.5 px-3 text-center ${
        ok ? 'text-success-text bg-success-bg' : 'text-warning-text bg-warning-bg'
      }`}
    >
      {ok ? (
        <IconCheck size={13} stroke="var(--color-success-text)" strokeWidth={2.6} />
      ) : (
        <IconAlertTriangle size={13} stroke="var(--color-warning-text)" strokeWidth={2.4} />
      )}
      <span>{children}</span>
    </div>
  )
}

type RowField = { key: Exclude<RowKey, 'description'>; label: string; placeholder: string; numeric: boolean }
const MONEY_FIELDS: RowField[] = [
  { key: 'rate', label: 'Rate (₹)', placeholder: 'If printed', numeric: true },
  { key: 'amount', label: 'Amount (₹)', placeholder: 'If printed', numeric: true },
]
/** A row's boxes after its description: goods are counted; a service is workers for days or hours. */
const ROW_FIELDS: Record<BillType, RowField[]> = {
  goods: [
    { key: 'quantity', label: 'Quantity', placeholder: 'e.g. 480', numeric: true },
    { key: 'unit', label: 'Unit', placeholder: 'e.g. Bags', numeric: false },
    ...MONEY_FIELDS,
  ],
  service: [
    { key: 'workers', label: 'No. of workers', placeholder: 'e.g. 6', numeric: true },
    { key: 'quantity', label: 'Days / hours', placeholder: 'e.g. 12', numeric: true },
    { key: 'unit', label: 'Unit', placeholder: 'Days or Hours', numeric: false },
    ...MONEY_FIELDS,
  ],
}

/**
 * Which kind of bill this is: a goods bill (materials delivered) or a service bill (labour, hire,
 * repairs). The supervisor picks it when sending; the office sees it and can correct it.
 */
export function BillTypeSwitch({ value, onChange, mark }: { value: BillType; onChange: (type: BillType) => void; mark?: Mark }) {
  return (
    <div>
      <SectionLabel title="Type of bill" right={<ReadMark mark={mark} />} />
      <div role="radiogroup" aria-label="Type of bill" className="grid grid-cols-2 gap-2.5">
        {(['goods', 'service'] as const).map((type) => {
          const active = type === value
          const Icon = type === 'goods' ? IconBill : IconUsers
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(type)}
              className={`rounded-[18px] px-3.5 py-3 flex items-center gap-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                active ? 'bg-accent text-white shadow-[0_8px_18px_-10px_var(--color-accent)]' : 'glass text-ink'
              }`}
            >
              <span className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${active ? 'bg-white/20' : 'bg-info-bg'}`}>
                <Icon size={17} stroke={active ? '#FFFFFF' : 'var(--color-accent-ink)'} />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold leading-tight">{BILL_TYPE_META[type].label}</span>
                <span className={`block text-[12.5px] leading-snug mt-0.5 ${active ? 'text-white/85' : 'text-ink-muted'}`}>
                  {BILL_TYPE_META[type].hint}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * The rows of a bill, one card each: a single-item bill has one, a multi-item bill one per line
 * of its table. On a service bill (`billType`) a row is a piece of work: workers, days or hours,
 * rate and amount. Rows can be added and removed; the quantities add up to "delivered". A value
 * changed from where its row started (the photo reading, or what was saved), or by an earlier
 * save (`editedFields`, from the bill's history), is marked EDITED.
 */
export function ItemsEditor({
  rows,
  onChange,
  showErrors = false,
  flagged = false,
  editedFields,
  billType = 'goods',
}: {
  rows: ItemRow[]
  onChange: (rows: ItemRow[]) => void
  billType?: BillType
  showErrors?: boolean
  /** The office was asked to double-check the quantities. */
  flagged?: boolean
  editedFields?: Set<string>
}) {
  const total = totalQuantity(rows)
  const unit = sharedUnit(rows)
  const nothingYet = rows.every(isEmptyRow)
  // Rows whose quantity × rate doesn't give the amount printed.
  const offRows = rows.filter((row) => rowCheck(row)?.addsUp === false).length
  const words = BILL_TYPE_META[billType]
  const service = billType === 'service'
  const fields = ROW_FIELDS[billType]

  function edit(index: number, key: RowKey, value: string) {
    onChange(rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)))
  }

  return (
    <div>
      <SectionLabel
        title={rows.length > 1 ? `${words.rows} · ${rows.length}` : words.row}
        right={
          <div className="text-[13px] text-ink-muted flex items-center gap-1.5">
            {flagged && (
              <span className="text-[9px] font-semibold text-warning-text bg-warning-bg rounded px-[5px] py-px">DOUBLE-CHECK</span>
            )}
            {offRows > 0 && (
              <span className="text-[12px] font-semibold text-warning-text bg-warning-bg rounded-full px-2 py-px">
                {offRows} {offRows === 1 ? "amount doesn't" : "amounts don't"} add up
              </span>
            )}
            {total !== null && (
              <span>
                {service ? 'Total' : 'Total qty'} <span className="font-semibold text-ink">{formatQty(total)}</span>
                {unit ? ` ${unit}` : ''}
              </span>
            )}
          </div>
        }
      />
      <div className="flex flex-col gap-2.5">
        {rows.map((row, index) => {
          const filled = !isEmptyRow(row) || (nothingYet && index === 0)
          const n = index + 1
          const changed = changedKeys(row)
          const fieldMark = (key: RowKey): Mark | undefined =>
            changed.has(key) || editedFields?.has(`items.${n}.${key}`) ? 'edited' : undefined
          const rowMark: Mark | undefined =
            changed.size > 0 || (editedFields && rowWasEdited(editedFields, n)) ? 'edited' : row.mark
          const sum = rowCheck(row)
          return (
            <div
              key={index}
              className={`glass rounded-[18px] p-3 flex flex-col gap-2.5 ${
                rowMark === 'check' || sum?.addsUp === false ? 'ring-1 ring-warning-border' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 min-h-[24px]">
                <div className="text-[13px] font-semibold text-label flex items-center gap-1.5 ml-1">
                  {rows.length > 1 ? `${words.row} ${n}` : 'Description'}
                  <ReadMark mark={rowMark} />
                </div>
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onChange(rows.filter((_, i) => i !== index))}
                    aria-label={`Remove ${words.row.toLowerCase()} ${n}`}
                    className="w-7 h-7 rounded-full bg-card/70 ring-1 ring-line/[0.05] flex items-center justify-center"
                  >
                    <IconClose size={13} stroke="var(--color-ink-muted)" strokeWidth={2.4} />
                  </button>
                )}
              </div>
              <textarea
                aria-label={`Item ${n} description`}
                rows={Math.min(4, Math.max(1, Math.ceil(row.description.length / 34)))}
                placeholder={service ? 'e.g. Plastering labour, 2nd floor' : 'e.g. OPC 53 Grade Cement, 50kg bags'}
                value={row.description}
                onChange={(e) => edit(index, 'description', e.target.value)}
                // Grows to fit a long description where the browser can; `rows` is the fallback.
                className={`${smallInput} resize-none leading-snug field-sizing-content max-h-[180px] ${
                  showErrors && filled && !row.description.trim() ? warnOutline : ''
                }`}
              />
              <div className="grid grid-cols-2 gap-2">
                {fields.map(({ key, label, placeholder, numeric }, position) => (
                  <SmallField
                    key={key}
                    // An odd number of boxes: the last one (the amount) takes the full width.
                    wide={fields.length % 2 === 1 && position === fields.length - 1}
                    id={`item-${n}-${key}`}
                    aria-label={`Item ${n} ${key}`}
                    label={label}
                    placeholder={placeholder}
                    numeric={numeric}
                    mark={fieldMark(key)}
                    invalid={key === 'quantity' && showErrors && filled && !row.quantity.trim()}
                    value={row[key]}
                    onChange={(value) => edit(index, key, value)}
                  />
                ))}
              </div>
              {sum && (
                <CheckLine ok={sum.addsUp}>
                  {(() => {
                    const product = `${service && row.workers.trim() ? 'Workers × ' : ''}${service ? 'Days/hours' : 'Quantity'} × Rate`
                    return sum.addsUp
                      ? `${product} = Amount`
                      : `${product} is ${formatMoney(sum.expected)}, but the amount says ${formatMoney(sum.expected + sum.difference)}`
                  })()}
                </CheckLine>
              )}
            </div>
          )
        })}
        <button
          type="button"
          onClick={() => onChange([...rows, emptyRow()])}
          className="flex items-center justify-center gap-1.5 rounded-[18px] border-2 border-dashed border-line/[0.09] text-accent-ink text-[14px] font-semibold py-3"
        >
          <IconPlus size={15} stroke="var(--color-accent-ink)" strokeWidth={2.6} />
          Add another {words.row.toLowerCase()}
        </button>
      </div>
    </div>
  )
}

/**
 * The money a bill states, laid out like the foot of the bill: taxable amount, GST, total. All
 * optional (a challan has none), numbers only, with a check that they add up once filled in.
 */
export function AmountsCard({
  amounts,
  onChange,
  marks = {},
  rows,
}: {
  amounts: Amounts
  onChange: (key: AmountKey, value: string) => void
  marks?: Partial<Record<AmountKey, Mark>>
  /** The bill's items, to check that their amounts add up to the taxable amount. */
  rows?: ItemRow[]
}) {
  const check = amountsCheck(amounts)
  const itemsCheck = rows ? itemsTotalCheck(rows, amounts) : null
  return (
    <div>
      <SectionLabel title="Amounts" right={<span className="text-[13px] text-ink-muted">If printed on the bill</span>} />
      <div className="glass rounded-[18px] px-3 py-1.5">
        {AMOUNT_FIELDS.map(({ key, label }) => {
          const total = key === 'totalAmount'
          return (
            <div
              key={key}
              className={`flex items-center justify-between gap-2 py-1.5 ${total ? 'border-t border-line/[0.07] mt-1 pt-2.5' : ''}`}
            >
              {/* min-w-0 + flex-wrap: where the label and its mark don't fit beside the box (a narrow
                  Desktop column), the mark goes under the label instead of pushing the box out. */}
              <label
                htmlFor={`amount-${key}`}
                className={`min-w-0 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[14px] ${total ? 'font-semibold' : 'text-label font-semibold'}`}
              >
                <span className="whitespace-nowrap">{label}</span>
                <ReadMark mark={marks[key]} />
              </label>
              <div className="w-[124px] flex-shrink-0">
                <NumberInput
                  id={`amount-${key}`}
                  aria-label={label}
                  placeholder="—"
                  value={amounts[key]}
                  onChange={(value) => onChange(key, value)}
                  className={`${smallInput} text-right ${total ? 'font-semibold' : ''} ${marks[key] === 'check' ? warnOutline : ''}`}
                  hintClassName="text-right mr-1"
                />
              </div>
            </div>
          )
        })}
        {(itemsCheck || check) && (
          <div className="flex flex-col gap-1.5 mt-1.5 mb-1">
            {itemsCheck && (
              <CheckLine ok={itemsCheck.addsUp}>
                {itemsCheck.addsUp
                  ? 'Item amounts add up to the taxable amount'
                  : `Item amounts add up to ${formatMoney(itemsCheck.sum)}: ${formatMoney(Math.abs(itemsCheck.difference))} ${
                      itemsCheck.difference > 0 ? 'less than' : 'more than'
                    } the taxable amount`}
              </CheckLine>
            )}
            {check && (
              <CheckLine ok={check.addsUp}>
                {check.addsUp
                  ? 'Taxable amount + GST = total'
                  : `Taxable amount + GST is ${formatMoney(Math.abs(check.difference))} ${check.difference > 0 ? 'less than' : 'more than'} the total`}
              </CheckLine>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
