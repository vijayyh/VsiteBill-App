import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { api, ApiError } from '../lib/api'
import { formatDateTime } from '../lib/format'
import { PRIORITIES, PRIORITY_META, formatDay } from '../lib/payments'
import { colors, ring } from '../lib/theme'
import type { Delivery, PaymentPriority } from '../lib/types'
import { DateField, SectionLabel } from './BillParts'
import { T } from './T'
import { Card, Tap } from './ui'

// Same as the web app's Paying card (frontend/src/components/PayingCard.tsx): the office's payment
// priority and due date for a bill, saved as soon as they change.
export function PayingCard({ delivery, onSaved }: { delivery: Delivery; onSaved: () => void }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const priority = delivery.paymentPriority ?? null
  const payment = delivery.payment

  async function save(body: { paymentPriority?: PaymentPriority | null; dueDate?: string | null }) {
    setSaving(true)
    setError(null)
    try {
      await api.patch(`/api/deliveries/${delivery.id}`, body)
      onSaved()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  const options: (PaymentPriority | null)[] = [...PRIORITIES, null]

  return (
    <View>
      <SectionLabel title="Paying" />
      <Card style={{ padding: 16, gap: 16 }}>
        {payment?.paidAt ? (
          <View>
            <T size={13} weight={700} color={colors.successText}>
              Paid · seen in the payment sheet {formatDateTime(payment.paidAt)}
            </T>
            {payment.paymentReference ? (
              <T size={12.5} weight={600} color={colors.inkMuted} style={{ marginTop: 2 }}>
                Ref: {payment.paymentReference}
              </T>
            ) : null}
          </View>
        ) : payment?.sheetStatus ? (
          <T size={12.5} color={colors.inkMuted}>
            Payment sheet status: {payment.sheetStatus}
          </T>
        ) : null}

        <View>
          <T size={12} weight={700} color={colors.label} style={{ marginBottom: 8 }}>
            Payment priority
          </T>
          <View accessibilityRole="radiogroup" style={styles.options}>
            {options.map((option) => {
              const meta = PRIORITY_META[option ?? 'none']
              const active = option === priority
              return (
                <Tap
                  key={option ?? 'none'}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active, disabled: saving }}
                  disabled={saving}
                  onPress={() => !active && void save({ paymentPriority: option })}
                  style={[styles.option, active ? { backgroundColor: meta.bg, ...ring(1, meta.fg) } : null]}
                >
                  <View style={[styles.dot, { backgroundColor: meta.dot }]} />
                  <T size={12.5} weight={700} color={active ? meta.fg : colors.inkMuted}>
                    {meta.label}
                  </T>
                </Tap>
              )
            })}
          </View>
        </View>

        <View>
          <DateField
            label={
              <T size={12} weight={700} color={colors.label}>
                Due date
              </T>
            }
            value={delivery.dueDate ?? ''}
            onChange={(value) => value && void save({ dueDate: value })}
          />
          <View style={styles.dueFoot}>
            <T size={11.5} lh={1.4} color={colors.inkFaint} style={{ flex: 1 }}>
              {delivery.dueDateDefault
                ? `Default: the bill date (${formatDay(delivery.billDate)}) + 30 days. Change it if the bill says otherwise.`
                : delivery.dueDate
                  ? 'Set by the office.'
                  : 'No bill date, so no default due date: enter one.'}
            </T>
            {!delivery.dueDateDefault && delivery.billDate ? (
              <Tap disabled={saving} onPress={() => void save({ dueDate: null })} hitSlop={8}>
                <T size={12} weight={600} color={colors.accent}>
                  Use default
                </T>
              </Tap>
            ) : null}
          </View>
        </View>
        {error ? (
          <T size={12.5} weight={600} color={colors.warningText}>
            {error}
          </T>
        ) : null}
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,255,255,0.8)',
    ...ring(1, 'rgba(0,0,0,0.06)'),
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dueFoot: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 6, paddingHorizontal: 4 },
})
