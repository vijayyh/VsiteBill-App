import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { api, ApiError } from '../lib/api'
import { formatDateTime } from '../lib/format'
import { formatDay } from '../lib/payments'
import { colors, edge, ring, surface } from '../lib/theme'
import type { Delivery, PaymentPriority } from '../lib/types'
import { PriorityPicker, SectionLabel } from './BillParts'
import { T } from './T'
import { Card } from './ui'

// Same as the web app's Paying card (frontend/src/components/PayingCard.tsx): how soon the bill
// should be paid (chosen by the supervisor when sending it) and the due date that gives. The
// office can change the priority; it's saved at once and moves the due date.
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

  return (
    <View>
      <SectionLabel title="Paying" />
      <Card style={{ padding: 16, gap: 16 }}>
        {payment?.paidAt ? (
          <View>
            <T size={14} weight={600} color={colors.successText}>
              Paid · seen in the payment sheet {formatDateTime(payment.paidAt)}
            </T>
            {payment.paymentReference ? (
              <T size={13.5} weight={600} color={colors.inkMuted} style={{ marginTop: 2 }}>
                Ref: {payment.paymentReference}
              </T>
            ) : null}
          </View>
        ) : payment?.sheetStatus ? (
          <T size={13.5} color={colors.inkMuted}>
            Payment sheet status: {payment.sheetStatus}
          </T>
        ) : null}

        <View>
          <View style={styles.priorityHead}>
            <T size={13} weight={600} color={colors.label}>
              Payment priority
            </T>
            {!priority ? (
              <T size={12.5} color={colors.inkFaint}>
                Not chosen yet
              </T>
            ) : null}
          </View>
          <PriorityPicker value={priority} onChange={(next) => void save({ paymentPriority: next })} disabled={saving} />
        </View>

        <View style={styles.due}>
          <View style={styles.dueTop}>
            <T size={13} weight={600} color={colors.label}>
              Due date
            </T>
            <T size={15} weight={600} style={{ fontVariant: ['tabular-nums'] }}>
              {formatDay(delivery.dueDate ?? null)}
            </T>
          </View>
          <T size={12.5} lh={1.4} color={colors.inkFaint} style={{ marginTop: 4 }}>
            {delivery.dueDateDefault
              ? `The bill date (${formatDay(delivery.billDate)}) + 30 days.`
              : delivery.dueDate
                ? 'Worked out from the priority, from the day it was chosen.'
                : 'No bill date yet, so no due date: choose a priority, or fill in the bill date.'}
          </T>
        </View>
        {error ? (
          <T size={13.5} weight={600} color={colors.warningText}>
            {error}
          </T>
        ) : null}
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  priorityHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  due: { borderRadius: 14, backgroundColor: surface(0.6), ...ring(1, edge(1)), paddingHorizontal: 14, paddingVertical: 10 },
  dueTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
})
