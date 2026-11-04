import { router } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native'
import { api, ApiError, useApiGet } from '../lib/api'
import { formatDateTime } from '../lib/format'
import { PRIORITIES, PRIORITY_META, URGENCY_META, daysText, formatDay, formatRupees } from '../lib/payments'
import { colors, glass, radii, ring } from '../lib/theme'
import type { PaymentEntry, PaymentPriority } from '../lib/types'
import { IconCheck, IconClipboardCheck } from './icons'
import { SelectField } from './SelectField'
import { T } from './T'
import { EmptyState, FilterTabs, SearchField, Tap, type TabOption } from './ui'

// Same as the web app's Payments view (frontend/src/screens/accountant/Payments.tsx): bills approved
// for payment, in paying order (priority, then the earliest due date), with Pending / Due soon /
// Past due / Completed tabs. Paid means Paid in the payment sheet, read back by the server.

interface PaymentsResponse {
  payments: PaymentEntry[]
  dueSoonDays: number
  creditDays: number
  sheetConnected: boolean
  sheetError: string | null
}

type Tab = 'PENDING' | 'DUE_SOON' | 'PAST_DUE' | 'COMPLETED'

const EMPTY: Record<Tab, { title: string; body: string }> = {
  PENDING: { title: 'Nothing waiting for payment', body: 'Bills approved for payment on their Payment tab appear here.' },
  DUE_SOON: { title: 'Nothing due soon', body: 'Unpaid bills due within the next week appear here.' },
  PAST_DUE: { title: 'Nothing past due', body: 'Unpaid bills whose due date has passed appear here.' },
  COMPLETED: { title: 'No paid bills yet', body: 'A bill marked Paid in the payment sheet moves here.' },
}

export function PaymentsQueue({ header, bottomSpace }: { header: ReactNode; bottomSpace: number }) {
  const { data, loading, error, refetch, refresh, refreshing } = useApiGet<PaymentsResponse>('/api/payments')
  const [tab, setTab] = useState<Tab>('PENDING')
  const [query, setQuery] = useState('')

  const payments = data?.payments ?? []
  const dueSoonDays = data?.dueSoonDays ?? 7
  const unpaid = payments.filter((p) => !p.paid)
  const lists: Record<Tab, PaymentEntry[]> = {
    PENDING: unpaid,
    DUE_SOON: unpaid.filter((p) => !p.rejected && p.daysLeft !== null && p.daysLeft >= 0 && p.daysLeft <= dueSoonDays),
    PAST_DUE: unpaid.filter((p) => !p.rejected && p.daysLeft !== null && p.daysLeft < 0),
    COMPLETED: payments.filter((p) => p.paid),
  }
  const tabs: TabOption<Tab>[] = [
    { key: 'PENDING', label: 'Pending', count: lists.PENDING.length },
    { key: 'DUE_SOON', label: 'Due soon', count: lists.DUE_SOON.length, dot: '#f97316' },
    { key: 'PAST_DUE', label: 'Past due', count: lists.PAST_DUE.length, dot: '#dc2626' },
    { key: 'COMPLETED', label: 'Completed', count: lists.COMPLETED.length, dot: colors.successText },
  ]
  const q = query.trim().toLowerCase()
  const visible = lists[tab].filter(
    (p) => !q || [p.vendor, p.invoiceNumber ?? '', p.payId, p.project.code, p.project.name].some((s) => s.toLowerCase().includes(q)),
  )

  return (
    <FlatList
      data={visible}
      keyExtractor={(p) => String(p.deliveryId)}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: bottomSpace }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.accent]} />}
      ListHeaderComponent={
        <View>
          {header}
          <View style={{ paddingHorizontal: 20 }}>
            <SearchField value={query} onChange={setQuery} placeholder="Search vendor, bill no., Pay ID or project" />
          </View>
          <View style={{ marginTop: 12, marginBottom: 12 }}>
            <FilterTabs tabs={tabs} value={tab} onChange={setTab} />
          </View>
          <View style={{ paddingHorizontal: 20, gap: 10, marginBottom: 10 }}>
            {data?.sheetError ? (
              <View style={[styles.note, { backgroundColor: colors.warningBg }]}>
                <T size={12.5} weight={600} color={colors.warningText}>
                  {data.sheetError}
                </T>
              </View>
            ) : null}
            {data && !data.sheetConnected ? (
              <View style={[styles.note, { backgroundColor: 'rgba(255,255,255,0.7)' }]}>
                <T size={12.5} color={colors.inkMuted}>
                  {"The payment sheet isn't connected, so payments can't be checked yet."}
                </T>
              </View>
            ) : null}
            {tab === 'PENDING' && unpaid.length > 0 ? (
              <T size={11.5} lh={1.4} color={colors.inkFaint} style={{ paddingHorizontal: 4 }}>
                In paying order: priority first, then the earliest due date. A bill with no due date of its own is due{' '}
                {data?.creditDays ?? 30} days after its bill date.
              </T>
            ) : null}
            {loading && !data ? (
              <T size={14} color={colors.inkMuted} style={{ textAlign: 'center', marginTop: 16 }}>
                Loading payments…
              </T>
            ) : null}
            {error && !data ? (
              <T size={14} color={colors.warningText} style={{ textAlign: 'center', marginTop: 16 }}>
                {error}
              </T>
            ) : null}
            {data && visible.length === 0 ? (
              <EmptyState
                icon={tab === 'COMPLETED' ? IconCheck : IconClipboardCheck}
                title={q ? 'No bills match your search' : EMPTY[tab].title}
                body={q ? undefined : EMPTY[tab].body}
              />
            ) : null}
          </View>
        </View>
      }
      renderItem={({ item }) => (
        <View style={{ paddingHorizontal: 20, marginBottom: 10 }}>
          <PaymentRow entry={item} onChanged={refetch} />
        </View>
      )}
    />
  )
}

export function PriorityBadge({ priority }: { priority: PaymentPriority | null | undefined }) {
  const meta = PRIORITY_META[priority ?? 'none']
  return (
    <View style={[styles.pill, { backgroundColor: meta.bg }]}>
      <View style={[styles.dot, { backgroundColor: meta.dot }]} />
      <T size={11} weight={700} color={meta.fg}>
        {meta.label}
      </T>
    </View>
  )
}

function PaymentRow({ entry, onChanged }: { entry: PaymentEntry; onChanged: () => void }) {
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const overdue = entry.urgency === 'overdue'
  const urgency = entry.urgency ? URGENCY_META[entry.urgency] : null

  async function setPriority(value: string) {
    setSaving(true)
    setProblem(null)
    try {
      await api.patch(`/api/deliveries/${entry.deliveryId}`, { paymentPriority: value || null })
      onChanged()
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : 'Could not save. Check your connection.')
    } finally {
      setSaving(false)
    }
  }

  const status = entry.paid ? 'Paid' : entry.sheetStatus || 'Awaiting payment'
  const open = () =>
    router.push({
      pathname: '/accountant/projects/[projectId]/review/[deliveryId]',
      params: { projectId: entry.projectId, deliveryId: String(entry.deliveryId), tab: 'payment' },
    })

  return (
    <View style={[glass, styles.card, overdue && ring(1, '#fca5a5'), entry.rejected && { opacity: 0.7 }]}>
      <Tap onPress={open}>
        <View style={styles.top}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={13.5} weight={700} numberOfLines={1}>
              {entry.vendor || 'Vendor not entered'}
            </T>
            <T size={11.5} color={colors.inkMuted} numberOfLines={1} style={{ marginTop: 1 }}>
              {entry.invoiceNumber ? `Bill ${entry.invoiceNumber} · ` : ''}
              {entry.project.code} · {entry.project.name}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T size={14} weight={700}>
              {formatRupees(entry.amount)}
            </T>
            <T size={11} color={colors.inkFaint}>
              {entry.payId}
            </T>
          </View>
        </View>
        <View style={styles.grid}>
          <T size={11.5} color={colors.inkFaint} style={styles.half}>
            Bill date{' '}
            <T size={11.5} weight={600} color={colors.ink}>
              {formatDay(entry.billDate)}
            </T>
          </T>
          <T size={11.5} color={colors.inkFaint} style={styles.half}>
            Due{' '}
            <T size={11.5} weight={600} color={overdue ? '#b91c1c' : colors.ink}>
              {formatDay(entry.dueDate)}
            </T>
            {entry.dueDateDefault ? ' (default)' : ''}
          </T>
          {entry.paid ? (
            <>
              <T size={11.5} color={colors.inkFaint} style={styles.half}>
                Paid{' '}
                <T size={11.5} weight={600} color={colors.ink}>
                  {entry.paidAt ? formatDateTime(entry.paidAt) : '—'}
                </T>
              </T>
              <T size={11.5} color={colors.inkFaint} numberOfLines={1} style={styles.half}>
                Ref{' '}
                <T size={11.5} weight={600} color={colors.ink}>
                  {entry.paymentReference || '—'}
                </T>
              </T>
            </>
          ) : (
            <T size={11.5} color={colors.inkMuted}>
              Status: {status}
            </T>
          )}
        </View>
      </Tap>

      <View style={styles.bottom}>
        <View style={styles.badges}>
          {entry.paid ? (
            <View style={[styles.pill, { backgroundColor: colors.successBg }]}>
              <IconCheck size={11} stroke={colors.successText} strokeWidth={3} />
              <T size={11} weight={700} color={colors.successText}>
                Completed
              </T>
            </View>
          ) : entry.rejected ? (
            <View style={[styles.pill, { backgroundColor: 'rgba(255,255,255,0.8)' }]}>
              <T size={11} weight={700} color={colors.inkMuted}>
                Rejected
              </T>
            </View>
          ) : urgency ? (
            <View style={[styles.pill, { backgroundColor: urgency.bg }]}>
              <T size={11} weight={700} color={urgency.fg}>
                {urgency.label}
              </T>
            </View>
          ) : null}
          {!entry.paid && !entry.rejected ? (
            <T size={11.5} weight={600} color={overdue ? '#b91c1c' : colors.inkMuted}>
              {daysText(entry)}
            </T>
          ) : null}
        </View>
        {entry.paid ? (
          <PriorityBadge priority={entry.paymentPriority} />
        ) : (
          <View style={{ width: 132 }}>
            <SelectField
              compact
              disabled={saving}
              value={entry.paymentPriority ?? ''}
              options={[{ value: '', label: 'Unassigned' }, ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))]}
              onChange={(value) => void setPriority(value)}
            />
          </View>
        )}
      </View>
      {problem ? (
        <T size={12} weight={600} color={colors.warningText} style={{ marginTop: 6 }}>
          {problem}
        </T>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.card, padding: 12 },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 4, marginTop: 10 },
  half: { width: '50%' },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 10 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, flexWrap: 'wrap' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  note: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12 },
})
