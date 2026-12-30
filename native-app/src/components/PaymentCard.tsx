import { useEffect, useRef, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { api, ApiError, useApiGet } from '../lib/api'
import { formatMoney, toNumber } from '../lib/bill'
import { formatDateTime } from '../lib/format'
import {
  BANK_BOXES,
  bankProblem,
  EMPTY_BANK,
  sameBank,
  TDS_HINTS,
  TDS_RATES,
  tdsAt,
  type BankBoxes,
  type PaymentDefaults,
} from '../lib/payment'
import { colors, edge, glass, glassStrong, line, radii, ring, surface } from '../lib/theme'
import type { Delivery, PaymentSheetStatus } from '../lib/types'
import { NumberField, SectionLabel } from './BillParts'
import { IconCheck } from './icons'
import { T } from './T'
import { Field, PrimaryButton, SecondaryButton, Tap } from './ui'

// Same as the web app's payment card (frontend/src/components/PaymentCard.tsx), the review screen's
// Payment tab: approving a matched bill for payment adds it as a row to the payment sheet the payment
// manager pays from.

const BOX = Object.fromEntries(BANK_BOXES.map((b) => [b.key, b])) as Record<keyof BankBoxes, (typeof BANK_BOXES)[number]>

function SmallLabel({ children }: { children: string }) {
  return (
    <T size={12} weight={600} color={colors.label}>
      {children}
    </T>
  )
}

/** The server gave no readable answer: it may or may not have added the bill before it stopped. */
const noAnswer = (err: unknown) => !(err instanceof ApiError) || err.message.startsWith('Request failed')

export function PaymentCard({
  delivery,
  onApproved,
  onCancel,
}: {
  delivery: Delivery
  onApproved: () => void
  /** Leaves the form (back to the bill). */
  onCancel: () => void
}) {
  const status = useApiGet<PaymentSheetStatus>('/api/payment-sheet').data
  const [category, setCategory] = useState('')
  const [bank, setBank] = useState<BankBoxes>(EMPTY_BANK)
  const [bankSource, setBankSource] = useState<PaymentDefaults['bankSource']>(null)
  const [photoBank, setPhotoBank] = useState<BankBoxes | null>(null)
  // The TDS % picked (0 = no TDS); null when nothing is picked or the ₹ was typed in.
  const [tdsRate, setTdsRate] = useState<number | null>(null)
  const [hold, setHold] = useState('')
  const [advance, setAdvance] = useState('')
  const [tds, setTds] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  // Set at once (state only after a redraw), so a quick second tap can't send the bill twice.
  const sending = useRef(false)

  const payment = delivery.payment
  const approvable = !payment && delivery.status === 'MATCHED'

  // The vendor's bank details as last entered (or else as on the bill photo) fill in the form.
  useEffect(() => {
    if (!approvable) return
    let current = true
    api
      .get<PaymentDefaults>(`/api/deliveries/${delivery.id}/payment`)
      .then((defaults) => {
        if (!current || !defaults.bank) return
        setBank((typed) => (Object.values(typed).some((v) => v.trim()) ? typed : { ...EMPTY_BANK, ...defaults.bank }))
        setBankSource(defaults.bankSource)
        setPhotoBank(defaults.photoBank)
      })
      .catch(() => {
        // Without the remembered details the form still works: they're typed in.
      })
    return () => {
      current = false
    }
  }, [approvable, delivery.id])

  const sheetUrl = status?.sheet?.url
  const sheetLink = sheetUrl ? (
    <Tap onPress={() => void Linking.openURL(sheetUrl)} hitSlop={6}>
      <T size={13} weight={600} color={colors.accentInk}>
        Open payment sheet ↗
      </T>
    </Tap>
  ) : undefined

  if (!payment && !approvable) {
    return (
      <View>
        <SectionLabel title="Payment" />
        <View style={[glass, styles.card]}>
          <T size={13.5} lh={1.625} color={colors.inkMuted}>
            Only a matched bill is approved for payment. Check it on the Bill tab and confirm the match, then approve it
            here.
          </T>
        </View>
      </View>
    )
  }

  if (payment) {
    const held = payment.amountOnHold + payment.advance + payment.tds
    return (
      <View>
        <SectionLabel title="Payment" right={sheetLink} />
        <View style={[glass, styles.card, { flexDirection: 'row', gap: 12 }]}>
          <View style={styles.okIcon}>
            <IconCheck size={16} stroke={colors.successText} strokeWidth={2.6} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={15} weight={600} color={colors.successText}>
              Approved for payment
            </T>
            <T size={13.5} style={{ marginTop: 2 }}>
              <T size={13.5} weight={600}>
                {payment.payId}
              </T>
              {payment.sheetRow ? ` · row ${payment.sheetRow} in the sheet` : ''} · {payment.category}
              {payment.tdsRate ? ` · TDS ${payment.tdsRate}%` : ''}
            </T>
            <T size={13.5} style={{ marginTop: 6 }}>
              Payable{' '}
              <T size={13.5} weight={600}>
                {formatMoney(payment.payable)}
              </T>
              {held > 0 ? (
                <T size={13.5} color={colors.inkMuted}>
                  {` (bill ${formatMoney(payment.billAmount)} − held ${formatMoney(held)})`}
                </T>
              ) : null}
            </T>
            <T size={12.5} color={colors.inkMuted} style={{ marginTop: 4 }}>
              {payment.approvedBy ? `${payment.approvedBy} · ` : ''}
              {formatDateTime(payment.approvedAt)}
            </T>
            <T size={12} lh={1.375} color={colors.inkFaint} style={{ marginTop: 8 }}>
              {"The payment manager marks it PAID and adds the slip in the sheet. Changes to this bill from now on don't change its row there, except its priority and due date."}
            </T>
          </View>
        </View>
      </View>
    )
  }

  const total = delivery.totalAmount
  const blocker = !status
    ? null
    : !status.googleConnected || !status.sheet
      ? "The payment sheet isn't connected yet. An admin connects it under Admin → Payment sheet."
      : !status.sheetsAllowed
        ? 'Google needs connecting again to allow the payment sheet (Admin → Google Drive → Reconnect).'
        : total == null
          ? 'Enter the bill’s total amount under Amounts and save, then approve it for payment.'
          : null

  const held = (toNumber(hold) ?? 0) + (toNumber(advance) ?? 0) + (toNumber(tds) ?? 0)
  const payable = total == null ? null : Math.round((total - held) * 100) / 100
  // TDS is on the amount before GST: the taxable amount when the bill has one.
  const tdsBase = delivery.taxableAmount ?? total
  const pickedRate = TDS_RATES.find((r) => r.rate === tdsRate)

  function pickRate(rate: number) {
    setTdsRate(rate)
    setTds(rate === 0 || tdsBase == null ? '' : String(tdsAt(rate, tdsBase)))
  }

  function setBox(key: keyof BankBoxes, value: string) {
    setBank((before) => ({ ...before, [key]: key === 'ifsc' ? value.toUpperCase() : value }))
  }

  async function approve() {
    if (!category) {
      setShowErrors(true)
      return
    }
    const problem = bankProblem(bank)
    if (problem) {
      setError(problem)
      return
    }
    if (sending.current) return
    sending.current = true
    setSaving(true)
    setError(null)
    try {
      await api.post(`/api/deliveries/${delivery.id}/payment`, {
        category,
        bank,
        amountOnHold: hold,
        advance,
        tds,
        tdsRate: tdsRate && toNumber(tds) ? tdsRate : null,
      })
      onApproved()
    } catch (err) {
      if (noAnswer(err)) {
        setError('The server didn’t answer. Wait a minute, then tap again if this bill still isn’t added. It won’t be added twice.')
        onApproved() // looks the bill up again: if it was added after all, the card says so
      } else setError((err as ApiError).message)
    } finally {
      sending.current = false
      setSaving(false)
    }
  }

  return (
    <View>
      <SectionLabel title="Approve for payment" right={sheetLink} />
      <View style={[glass, styles.card]}>
        {!status ? (
          <T size={13.5} color={colors.inkMuted}>
            Loading…
          </T>
        ) : null}
        {blocker ? (
          <T size={13.5} lh={1.625} color={colors.inkMuted}>
            {blocker}
          </T>
        ) : null}

        {status && !blocker && total != null ? (
          <View style={{ gap: 14 }}>
            <T size={13.5} lh={1.625} color={colors.inkMuted}>
              Approving adds this bill to the payment sheet for the payment manager.
            </T>
            <View>
              <View style={{ marginBottom: 6, marginLeft: 4 }}>
                <SmallLabel>Category</SmallLabel>
              </View>
              <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Category">
                {status.categories.map((c) => {
                  const active = category === c
                  return (
                    <Tap
                      key={c}
                      onPress={() => setCategory(c)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      style={[styles.chip, active ? { backgroundColor: colors.accent } : glassStrong]}
                    >
                      <T size={13.5} weight={600} color={active ? colors.white : colors.ink}>
                        {c}
                      </T>
                    </Tap>
                  )
                })}
              </View>
              {showErrors && !category ? (
                <T size={12} weight={600} color={colors.warningText} style={{ marginTop: 4, marginLeft: 4 }}>
                  Pick a category
                </T>
              ) : null}
            </View>

            <View>
              <View style={{ marginBottom: 6, marginLeft: 4 }}>
                <T size={12} weight={600} color={colors.label}>
                  Bank details{' '}
                  <T size={12} color={colors.inkFaint}>
                    {bankSource === 'photo'
                      ? '(read from the bill: check them)'
                      : bankSource === 'remembered'
                        ? '(as saved for this vendor)'
                        : '(saved for this vendor)'}
                  </T>
                </T>
              </View>
              <View style={{ gap: 8 }}>
                <Field
                  key="accountName"
                  label={<SmallLabel>{BOX.accountName.label}</SmallLabel>}
                  placeholder={BOX.accountName.placeholder}
                  value={bank.accountName}
                  onChangeText={(value) => setBox('accountName', value)}
                  autoCorrect={false}
                  autoCapitalize="words"
                />
                <Field
                  key="accountNumber"
                  label={<SmallLabel>{BOX.accountNumber.label}</SmallLabel>}
                  placeholder={BOX.accountNumber.placeholder}
                  value={bank.accountNumber}
                  onChangeText={(value) => setBox('accountNumber', value)}
                  autoCorrect={false}
                  keyboardType="number-pad"
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Field
                    key="ifsc"
                    style={{ flex: 1 }}
                    label={<SmallLabel>{BOX.ifsc.label}</SmallLabel>}
                    placeholder={BOX.ifsc.placeholder}
                    value={bank.ifsc}
                    onChangeText={(value) => setBox('ifsc', value)}
                    autoCorrect={false}
                    autoCapitalize="characters"
                  />
                  <Field
                    key="bankName"
                    style={{ flex: 1 }}
                    label={<SmallLabel>{BOX.bankName.label}</SmallLabel>}
                    placeholder={BOX.bankName.placeholder}
                    value={bank.bankName}
                    onChangeText={(value) => setBox('bankName', value)}
                    autoCorrect={false}
                    autoCapitalize="words"
                  />
                </View>
                <Field
                  key="branch"
                  label={<SmallLabel>{BOX.branch.label}</SmallLabel>}
                  placeholder={BOX.branch.placeholder}
                  value={bank.branch}
                  onChangeText={(value) => setBox('branch', value)}
                  autoCorrect={false}
                  autoCapitalize="words"
                />
              </View>
              {photoBank && bankSource === 'remembered' && !sameBank(bank, photoBank) ? (
                <View style={styles.otherAccount}>
                  <T size={12.5} lh={1.375} color={colors.warningText} style={{ flex: 1 }}>
                    {`This bill shows a different account: ${[photoBank.bankName, photoBank.accountNumber].filter(Boolean).join(' ')}`}
                  </T>
                  <Tap onPress={() => setBank(photoBank)} hitSlop={8}>
                    <T size={12.5} weight={600} color={colors.warningText} style={{ textDecorationLine: 'underline' }}>
                      Use it
                    </T>
                  </Tap>
                </View>
              ) : null}
            </View>

            <View>
              <View style={{ marginBottom: 6, marginLeft: 4 }}>
                <SmallLabel>TDS rate</SmallLabel>
              </View>
              <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="TDS rate">
                {[{ rate: 0, label: 'No TDS' }, ...TDS_RATES].map((r) => {
                  const active = tdsRate === r.rate
                  return (
                    <Tap
                      key={r.rate}
                      onPress={() => pickRate(r.rate)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      style={[styles.chip, active ? { backgroundColor: colors.accent } : glassStrong]}
                    >
                      <T size={13.5} weight={600} color={active ? colors.white : colors.ink}>
                        {r.label}
                      </T>
                    </Tap>
                  )
                })}
              </View>
              <T size={12} lh={1.375} color={colors.inkMuted} style={{ marginTop: 6, marginLeft: 4 }}>
                {pickedRate && tdsBase != null
                  ? `${pickedRate.forWhat}. ${pickedRate.label} of ${formatMoney(tdsBase)}${
                      delivery.taxableAmount != null ? ' (before GST)' : ''
                    } = ${formatMoney(tdsAt(pickedRate.rate, tdsBase))}.`
                  : (TDS_HINTS[category] ?? 'Pick a rate to work the TDS out, or type it in below.')}
              </T>
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <NumberField style={{ flex: 1 }} label={<SmallLabel>On hold (₹)</SmallLabel>} placeholder="0" value={hold} onChange={setHold} />
              <NumberField style={{ flex: 1 }} label={<SmallLabel>Advance (₹)</SmallLabel>} placeholder="0" value={advance} onChange={setAdvance} />
              <NumberField style={{ flex: 1 }} label={<SmallLabel>TDS (₹)</SmallLabel>}
                placeholder="0"
                value={tds}
                onChange={(value) => {
                  setTds(value)
                  setTdsRate(null) // typed in: no longer the picked rate
                }}
              />
            </View>

            <View style={styles.summary}>
              <View style={styles.summaryRow}>
                <T size={13.5} color={colors.inkMuted}>
                  Bill amount
                </T>
                <T size={13.5}>{formatMoney(total)}</T>
              </View>
              {held > 0 ? (
                <View style={styles.summaryRow}>
                  <T size={13.5} color={colors.inkMuted}>
                    Held back
                  </T>
                  <T size={13.5}>− {formatMoney(held)}</T>
                </View>
              ) : null}
              <View style={[styles.summaryRow, styles.summaryTotal]}>
                <T size={13.5} weight={600}>
                  Payable
                </T>
                <T size={13.5} weight={600} color={payable != null && payable < 0 ? colors.warningText : colors.ink}>
                  {payable != null ? formatMoney(payable) : '—'}
                </T>
              </View>
            </View>

            {error ? (
              <T size={13} weight={600} color={colors.warningText}>
                {error}
              </T>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <SecondaryButton onPress={onCancel} disabled={saving} style={{ flex: 1, paddingVertical: 12 }}>
                <T size={14.5} weight={600}>
                  Cancel
                </T>
              </SecondaryButton>
              <PrimaryButton onPress={() => void approve()} disabled={saving} style={{ flex: 1.6, paddingVertical: 12 }}>
                <T size={14.5} weight={600} color={colors.white}>
                  {saving ? 'Adding…' : 'Add to payment sheet'}
                </T>
              </PrimaryButton>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 16 },
  okIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.successBg, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radii.full, paddingHorizontal: 12, paddingVertical: 6 },
  otherAccount: {
    marginTop: 8,
    borderRadius: 12,
    backgroundColor: colors.warningBg,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  summary: { borderRadius: 14, backgroundColor: surface(0.6), ...ring(1, edge(1)), paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  summaryTotal: { borderTopWidth: 1, borderTopColor: line(0.06), paddingTop: 4, marginTop: 2 },
})
