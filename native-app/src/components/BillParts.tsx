import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { useState, type ReactNode } from 'react'
import { Platform, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native'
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
import { PRIORITIES, PRIORITY_META } from '../lib/payments'
import type { BillType, PaymentPriority } from '../lib/types'
import { alpha, colors, fonts, glass, glassStrong, line, radii, ring, surface } from '../lib/theme'
import { IconAlertTriangle, IconBill, IconCalendar, IconCamera, IconCheck, IconClose, IconPencil, IconPlus, IconUsers } from './icons'
import { T } from './T'
import { Tap } from './ui'

// Native versions of the web app's bill parts (frontend/src/components/BillParts.tsx).

/** The mark beside a value's label (it doesn't change the label's height). */
export function ReadMark({ mark }: { mark?: Mark }) {
  if (mark === 'edited') {
    return (
      <View style={[st.chip, { backgroundColor: colors.infoBg }]} accessibilityLabel="Edited">
        <IconPencil size={9} stroke={colors.accentInk} strokeWidth={2.6} />
        <T size={9.5} weight={600} lh={1.2} color={colors.accentInk}>
          EDITED
        </T>
      </View>
    )
  }
  if (mark === 'check') {
    return (
      <View style={[st.chip, { backgroundColor: colors.warningBg }]} accessibilityLabel="Unclear on the photo">
        <T size={9.5} weight={600} lh={1.2} color={colors.warningText}>
          CHECK
        </T>
      </View>
    )
  }
  if (mark === 'read') {
    return (
      <View style={st.readMark} accessibilityLabel="Filled in from the photo">
        <IconCamera size={11} stroke={colors.accentInk} />
      </View>
    )
  }
  return null
}

/** A field's label with its mark after it. */
export function MarkedLabel({ label, mark }: { label: string; mark?: Mark }) {
  return (
    <>
      <T size={13} weight={600} color={colors.label}>
        {label}
      </T>
      <ReadMark mark={mark} />
    </>
  )
}

/** Small caps heading over a group of fields, with an optional note at its right. */
export function SectionLabel({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={st.sectionLabel}>
      <T size={18} weight={600} lh={1.25} color={colors.inkMuted} style={st.sectionTitle}>
        {title}
      </T>
      {right}
    </View>
  )
}

/** Shown under a number box when something other than a number was typed (and dropped). */
export function NumbersOnly({ style }: { style?: StyleProp<TextStyle> }) {
  return (
    <T size={12} weight={600} color={colors.warningText} style={[{ marginTop: 4 }, style]} accessibilityRole="alert">
      Numbers only
    </T>
  )
}

/**
 * A frosted box with a text input, outlined while focused or when something is wrong. With
 * `numeric`, anything that isn't a digit or the one decimal point is dropped as it's typed or
 * pasted, with "Numbers only" under the box when that happens.
 */
function BoxInput({
  value,
  onChangeText,
  numeric = false,
  invalid = false,
  frameStyle,
  inputStyle,
  hintStyle,
  ...input
}: Omit<TextInputProps, 'value' | 'onChangeText' | 'style'> & {
  value: string
  onChangeText: (value: string) => void
  numeric?: boolean
  invalid?: boolean
  frameStyle?: StyleProp<ViewStyle>
  inputStyle?: StyleProp<TextStyle>
  hintStyle?: StyleProp<TextStyle>
}) {
  const [focused, setFocused] = useState(false)
  const [rejected, setRejected] = useState(false)
  return (
    <>
      {/* The outline is drawn by a wrapper: changing it on the TextInput itself makes Android drop its padding. */}
      <View style={[glassStrong, st.boxFrame, rejected || (!focused && invalid) ? st.invalid : focused ? st.focused : null, frameStyle]}>
        <TextInput
          {...input}
          value={value}
          keyboardType={numeric ? 'decimal-pad' : input.keyboardType}
          onChangeText={(text) => {
            if (!numeric) return onChangeText(text)
            const typed = numberOnly(text)
            setRejected(typed.rejected)
            onChangeText(typed.value)
          }}
          onFocus={(e) => {
            setFocused(true)
            input.onFocus?.(e)
          }}
          onBlur={(e) => {
            setFocused(false)
            setRejected(false)
            input.onBlur?.(e)
          }}
          placeholderTextColor={colors.inkFaint}
          underlineColorAndroid="transparent"
          style={[st.boxInput, inputStyle]}
        />
      </View>
      {rejected ? <NumbersOnly style={hintStyle} /> : null}
    </>
  )
}

/** The web's Field for a number: label above, numbers-only box below. */
export function NumberField({
  label,
  value,
  onChange,
  invalid,
  style,
  placeholder,
}: {
  label: ReactNode
  value: string
  onChange: (value: string) => void
  invalid?: boolean
  style?: StyleProp<ViewStyle>
  placeholder?: string
}) {
  return (
    <View style={style}>
      <View style={st.fieldLabel}>{label}</View>
      <BoxInput
        numeric
        value={value}
        onChangeText={onChange}
        invalid={invalid}
        placeholder={placeholder}
        frameStyle={{ borderRadius: 16 }}
        inputStyle={st.fieldInput}
        hintStyle={{ marginLeft: 12 }}
      />
    </View>
  )
}

function isoDate(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * The web's date field (`<input type="date">`): shows the date as dd-mm-yyyy and opens the phone's
 * own date picker. The value is YYYY-MM-DD, as the API takes it.
 */
export function DateField({
  label,
  value,
  onChange,
  invalid = false,
  style,
}: {
  label: ReactNode
  value: string
  onChange: (value: string) => void
  invalid?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const [iosOpen, setIosOpen] = useState(false)
  const date = value ? new Date(`${value}T00:00:00`) : new Date()
  const shown = value ? value.split('-').reverse().join('-') : ''

  function pick() {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: date, mode: 'date', onValueChange: (_, picked) => onChange(isoDate(picked)) })
    } else {
      setIosOpen((open) => !open)
    }
  }

  return (
    <View style={style}>
      <View style={st.fieldLabel}>{typeof label === 'string' ? <T size={13} weight={600} color={colors.label}>{label}</T> : label}</View>
      <Tap onPress={pick} accessibilityRole="button" accessibilityLabel={`Bill date${shown ? `, ${shown}` : ''}`} style={[glassStrong, st.boxFrame, st.dateBox, invalid && st.invalid, { borderRadius: 16 }]}>
        <T size={15} lh={1.5} color={shown ? colors.ink : colors.inkFaint} style={{ flex: 1 }}>
          {shown || 'dd-mm-yyyy'}
        </T>
        <IconCalendar size={16} stroke={colors.ink} />
      </Tap>
      {iosOpen ? (
        <DateTimePicker value={date} mode="date" display="inline" onValueChange={(_, picked) => onChange(isoDate(picked))} />
      ) : null}
    </View>
  )
}

function SmallField({
  label,
  value,
  onChange,
  numeric = false,
  mark,
  invalid = false,
  placeholder,
  accessibilityLabel,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  numeric?: boolean
  mark?: Mark
  invalid?: boolean
  placeholder: string
  accessibilityLabel: string
}) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={st.smallLabel}>
        <T size={12} weight={600} color={colors.label}>
          {label}
        </T>
        <ReadMark mark={mark} />
      </View>
      <BoxInput
        numeric={numeric}
        value={value}
        onChangeText={onChange}
        invalid={invalid}
        placeholder={placeholder}
        accessibilityLabel={accessibilityLabel}
        hintStyle={{ marginLeft: 8 }}
      />
    </View>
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

/** One line saying whether a sum on the bill works out: green with a tick, or amber with what's off. */
function CheckLine({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <View accessibilityRole="text" style={[st.addsUp, { marginTop: 0, marginBottom: 0, backgroundColor: ok ? colors.successBg : colors.warningBg }]}>
      {ok ? (
        <IconCheck size={13} stroke={colors.successText} strokeWidth={2.6} />
      ) : (
        <IconAlertTriangle size={13} stroke={colors.warningText} strokeWidth={2.4} />
      )}
      <T size={12.5} weight={600} color={ok ? colors.successText : colors.warningText} style={{ flexShrink: 1, textAlign: 'center' }}>
        {children}
      </T>
    </View>
  )
}

/**
 * Which kind of bill this is: a goods bill (materials delivered) or a service bill (labour, hire,
 * repairs). The supervisor picks it when sending; the office sees it and can correct it.
 */
export function BillTypeSwitch({ value, onChange, mark }: { value: BillType; onChange: (type: BillType) => void; mark?: Mark }) {
  return (
    <View>
      <SectionLabel title="Type of bill" right={<ReadMark mark={mark} />} />
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 10 }}>
        {(['goods', 'service'] as const).map((type) => {
          const active = type === value
          const Icon = type === 'goods' ? IconBill : IconUsers
          return (
            <Tap
              key={type}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => onChange(type)}
              style={[st.typeOption, active ? { backgroundColor: colors.accent } : glass]}
            >
              <View style={[st.typeIcon, { backgroundColor: active ? 'rgba(255,255,255,0.2)' : colors.infoBg }]}>
                <Icon size={17} stroke={active ? colors.white : colors.accentInk} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={15} weight={600} lh={1.2} color={active ? colors.white : colors.ink}>
                  {BILL_TYPE_META[type].label}
                </T>
                <T size={12.5} lh={1.3} color={active ? 'rgba(255,255,255,0.85)' : colors.inkMuted} style={{ marginTop: 2 }}>
                  {BILL_TYPE_META[type].hint}
                </T>
              </View>
            </Tap>
          )
        })}
      </View>
    </View>
  )
}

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
    <View accessibilityRole="radiogroup" style={[st.priorityGrid, invalid && st.priorityInvalid]}>
      {[PRIORITIES.slice(0, 2), PRIORITIES.slice(2)].map((pair, line) => (
        <View key={line} style={{ flexDirection: 'row', gap: 8 }}>
          {pair.map((priority) => {
            const meta = PRIORITY_META[priority]
            const active = priority === value
            return (
              <Tap
                key={priority}
                accessibilityRole="radio"
                accessibilityState={{ checked: active, disabled }}
                disabled={disabled}
                onPress={() => !active && onChange(priority)}
                style={[st.priorityOption, active ? { backgroundColor: meta.bg, ...ring(1, meta.fg) } : glass, disabled && { opacity: 0.6 }]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={[st.priorityDot, { backgroundColor: meta.dot }]} />
                  <T size={15} weight={600} lh={1.2} color={active ? meta.fg : colors.ink} numberOfLines={1}>
                    {meta.label}
                  </T>
                </View>
                <T size={12.5} lh={1.3} color={active ? meta.fg : colors.inkMuted} style={{ marginTop: 2, paddingLeft: 16 }}>
                  {meta.hint}
                </T>
              </Tap>
            )
          })}
        </View>
      ))}
    </View>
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
  // The boxes two to a line (an odd one out, the amount, takes the whole line).
  const lines: RowField[][] = []
  for (let i = 0; i < fields.length; i += 2) lines.push(fields.slice(i, i + 2))

  function edit(index: number, key: RowKey, value: string) {
    onChange(rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)))
  }

  return (
    <View>
      <SectionLabel
        title={rows.length > 1 ? `${words.rows} · ${rows.length}` : words.row}
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', flexShrink: 1 }}>
            {offRows > 0 ? (
              <View style={[st.doubleCheck, { borderRadius: radii.full, paddingHorizontal: 8 }]}>
                <T size={12} weight={600} color={colors.warningText}>
                  {offRows} {offRows === 1 ? "amount doesn't" : "amounts don't"} add up
                </T>
              </View>
            ) : null}
            {flagged ? (
              <View style={st.doubleCheck}>
                <T size={9} weight={600} color={colors.warningText}>
                  DOUBLE-CHECK
                </T>
              </View>
            ) : null}
            {total !== null ? (
              <T size={13} color={colors.inkMuted}>
                {service ? 'Total' : 'Total qty'}{' '}
                <T size={13} weight={600}>
                  {formatQty(total)}
                </T>
                {unit ? ` ${unit}` : ''}
              </T>
            ) : null}
          </View>
        }
      />
      <View style={{ gap: 10 }}>
        {rows.map((row, index) => {
          const filled = !isEmptyRow(row) || (nothingYet && index === 0)
          const n = index + 1
          const changed = changedKeys(row)
          const fieldMark = (key: RowKey): Mark | undefined =>
            changed.has(key) || editedFields?.has(`items.${n}.${key}`) ? 'edited' : undefined
          const rowMark: Mark | undefined =
            changed.size > 0 || (editedFields && rowWasEdited(editedFields, n)) ? 'edited' : row.mark
          const sum = rowCheck(row)
          const product = `${service && row.workers.trim() ? 'Workers × ' : ''}${service ? 'Days/hours' : 'Quantity'} × Rate`
          return (
            <View
              key={index}
              style={[glass, st.itemCard, (rowMark === 'check' || sum?.addsUp === false) && ring(1, colors.warningBorder)]}
            >
              <View style={st.itemHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 4 }}>
                  <T size={13} weight={600} color={colors.label}>
                    {rows.length > 1 ? `${words.row} ${n}` : 'Description'}
                  </T>
                  <ReadMark mark={rowMark} />
                </View>
                {rows.length > 1 ? (
                  <Tap onPress={() => onChange(rows.filter((_, i) => i !== index))} accessibilityLabel={`Remove ${words.row.toLowerCase()} ${n}`} hitSlop={6} style={st.remove}>
                    <IconClose size={13} stroke={colors.inkMuted} strokeWidth={2.4} />
                  </Tap>
                ) : null}
              </View>
              <BoxInput
                multiline
                accessibilityLabel={`Item ${n} description`}
                placeholder={service ? 'e.g. Plastering labour, 2nd floor' : 'e.g. OPC 53 Grade Cement, 50kg bags'}
                value={row.description}
                onChangeText={(value) => edit(index, 'description', value)}
                invalid={showErrors && filled && !row.description.trim()}
                inputStyle={st.description}
              />
              <View style={st.grid}>
                {lines.map((pair, line) => (
                  <View key={line} style={{ flexDirection: 'row', gap: 8 }}>
                    {pair.map(({ key, label, placeholder, numeric }) => (
                      <SmallField
                        key={key}
                        label={label}
                        placeholder={placeholder}
                        numeric={numeric}
                        mark={fieldMark(key)}
                        invalid={key === 'quantity' && showErrors && filled && !row.quantity.trim()}
                        accessibilityLabel={`Item ${n} ${key}`}
                        value={row[key]}
                        onChange={(value) => edit(index, key, value)}
                      />
                    ))}
                  </View>
                ))}
              </View>
              {sum ? (
                <CheckLine ok={sum.addsUp}>
                  {sum.addsUp
                    ? `${product} = Amount`
                    : `${product} is ${formatMoney(sum.expected)}, but the amount says ${formatMoney(sum.expected + sum.difference)}`}
                </CheckLine>
              ) : null}
            </View>
          )
        })}
        <Tap onPress={() => onChange([...rows, emptyRow()])} style={st.addItem}>
          <IconPlus size={15} stroke={colors.accentInk} strokeWidth={2.6} />
          <T size={14} weight={600} color={colors.accentInk}>
            Add another {words.row.toLowerCase()}
          </T>
        </Tap>
      </View>
    </View>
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
    <View>
      <SectionLabel
        title="Amounts"
        right={
          <T size={13} color={colors.inkMuted}>
            If printed on the bill
          </T>
        }
      />
      <View style={[glass, st.amounts]}>
        {AMOUNT_FIELDS.map(({ key, label }) => {
          const total = key === 'totalAmount'
          return (
            <View key={key} style={[st.amountRow, total && st.totalRow]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
                <T size={14} weight={total ? 700 : 600} color={total ? colors.ink : colors.label} numberOfLines={1}>
                  {label}
                </T>
                <ReadMark mark={marks[key]} />
              </View>
              <View style={{ width: 124, flexShrink: 0 }}>
                <BoxInput
                  numeric
                  accessibilityLabel={label}
                  placeholder="—"
                  value={amounts[key]}
                  onChangeText={(value) => onChange(key, value)}
                  invalid={marks[key] === 'check'}
                  inputStyle={[st.amountInput, total && { fontFamily: fonts[700] }]}
                  hintStyle={{ textAlign: 'right', marginRight: 4 }}
                />
              </View>
            </View>
          )
        })}
        {itemsCheck || check ? (
          <View style={{ gap: 6, marginTop: 6, marginBottom: 4 }}>
            {itemsCheck ? (
              <CheckLine ok={itemsCheck.addsUp}>
                {itemsCheck.addsUp
                  ? 'Item amounts add up to the taxable amount'
                  : `Item amounts add up to ${formatMoney(itemsCheck.sum)}: ${formatMoney(Math.abs(itemsCheck.difference))} ${
                      itemsCheck.difference > 0 ? 'less than' : 'more than'
                    } the taxable amount`}
              </CheckLine>
            ) : null}
            {check ? (
              <CheckLine ok={check.addsUp}>
                {check.addsUp
                  ? 'Taxable amount + GST = total'
                  : `Taxable amount + GST is ${formatMoney(Math.abs(check.difference))} ${check.difference > 0 ? 'less than' : 'more than'} the total`}
              </CheckLine>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radii.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginVertical: -3,
  },
  readMark: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.infoBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: -3,
  },
  sectionLabel: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, marginBottom: 10, marginHorizontal: 4 },
  sectionTitle: {},
  fieldLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6, marginLeft: 12 },
  fieldInput: { paddingHorizontal: 16, paddingVertical: 12, fontSize: 15 },
  smallLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4, marginLeft: 8, minHeight: 16 },
  boxFrame: { borderRadius: 12 },
  boxInput: {
    backgroundColor: 'transparent',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts[400],
    fontSize: 15,
    color: colors.ink,
  },
  focused: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: alpha(colors.accentInk, 0.5) },
  invalid: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: alpha(colors.warningText, 0.7) },
  dateBox: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  description: { lineHeight: 19, maxHeight: 180, textAlignVertical: 'top' },
  itemCard: { borderRadius: 18, padding: 12, gap: 10 },
  itemHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 24 },
  remove: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: surface(0.7),
    ...ring(1, line(0.05)),
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { gap: 8 },
  addItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 18,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: line(0.09),
    paddingVertical: 12,
  },
  doubleCheck: { backgroundColor: colors.warningBg, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  typeOption: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12 },
  typeIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  priorityGrid: { gap: 8, borderRadius: 20 },
  priorityInvalid: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: alpha(colors.warningText, 0.7), outlineOffset: 4 },
  priorityOption: { flex: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  priorityDot: { width: 8, height: 8, borderRadius: 4 },
  amounts: { borderRadius: 18, paddingHorizontal: 12, paddingVertical: 6 },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 6 },
  totalRow: { borderTopWidth: 1, borderTopColor: line(0.07), marginTop: 4, paddingTop: 10 },
  amountInput: { textAlign: 'right' },
  addsUp: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radii.full,
    marginTop: 6,
    marginBottom: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
})
