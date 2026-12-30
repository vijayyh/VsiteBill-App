import { router, type Href } from 'expo-router'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { unnamedBill } from '../lib/bill'
import { formatDateTime, formatQty } from '../lib/format'
import { PRIORITY_META } from '../lib/payments'
import { STATUS_META } from '../lib/status'
import { colors, edge, fonts, glass, radii, ring } from '../lib/theme'
import type { AdminDelivery, BillType, DeliveryStatus, PaymentPriority, ReadingState } from '../lib/types'
import { AuthImage } from './AuthImage'
import { IconCloud } from './icons'
import { T } from './T'
import { Tap } from './ui'

// Native versions of StatusBadge, BillSummary and BillRow from the web app.

export function StatusBadge({ status }: { status: DeliveryStatus }) {
  const meta = STATUS_META[status]
  return (
    <View style={[styles.badge, { backgroundColor: meta.bg }]}>
      <View style={[styles.badgeDot, { backgroundColor: meta.dot }]} />
      <T size={13} weight={600} color={meta.text} numberOfLines={1}>
        {meta.label}
      </T>
    </View>
  )
}

/** A small "Service" tag for a service bill, and the payment priority, under a bill's item line. */
function BillTags({ billType, priority }: { billType?: BillType | string; priority?: PaymentPriority | null }) {
  if (billType !== 'service' && !priority) return null
  const meta = priority ? PRIORITY_META[priority] : null
  return (
    <View style={styles.tags}>
      {billType === 'service' ? (
        <View style={[styles.tag, { backgroundColor: colors.infoBg }]}>
          <T size={11} weight={600} color={colors.accentInk}>
            Service
          </T>
        </View>
      ) : null}
      {meta ? (
        <View style={[styles.tag, { backgroundColor: meta.bg }]}>
          <View style={[styles.badgeDot, { backgroundColor: meta.dot }]} />
          <T size={11} weight={600} color={meta.fg}>
            {meta.label}
          </T>
        </View>
      ) : null}
    </View>
  )
}

function Stat({ label, value, warn = false, grow = false }: { label: string; value: string; warn?: boolean; grow?: boolean }) {
  return (
    <View style={{ flex: 1, minWidth: 0, flexGrow: grow ? 1 : 1 }}>
      <T size={11.5} weight={600} color={colors.inkFaint} numberOfLines={1} style={styles.statLabel}>
        {label}
      </T>
      <T size={15} weight={600} color={warn ? colors.warningText : colors.ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </T>
    </View>
  )
}

/** The text body of a bill card: vendor/item, a badge, quantities, PO, note and a footer line. */
export function BillSummary({
  vendor,
  item,
  badge,
  delivered,
  ordered,
  poNumber,
  note,
  byline,
  timestamp,
  inDrive = false,
  billType,
  priority,
  readingState,
}: {
  billType?: BillType | string
  priority?: PaymentPriority | null
  /** What to say while the vendor and items aren't known ("queued": unread, still on this phone). */
  readingState?: ReadingState | 'queued' | null
  vendor: string
  item: string
  badge: ReactNode
  delivered: number | null
  ordered?: number | null
  poNumber: string | null
  note?: string | null
  byline?: string | null
  timestamp: string
  inDrive?: boolean
}) {
  const unnamed = unnamedBill(readingState)
  const mismatch = ordered != null && delivered != null && ordered !== delivered
  return (
    <View>
      <View style={styles.summaryTop}>
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <T size={15} weight={600} numberOfLines={1}>
            {vendor || unnamed.vendor}
          </T>
          <T size={13} color={colors.inkMuted} numberOfLines={1} style={{ marginTop: 1 }}>
            {item || unnamed.item}
          </T>
          <BillTags billType={billType} priority={priority} />
        </View>
        {badge}
      </View>

      <View style={styles.stats}>
        <Stat label={billType === 'service' ? 'Days / hrs' : 'Delivered'} value={formatQty(delivered)} warn={mismatch} />
        {ordered !== undefined ? <Stat label="Ordered" value={formatQty(ordered)} /> : null}
        <Stat label="PO no." value={poNumber || '—'} />
      </View>

      {note ? (
        <T size={12.5} color={colors.inkMuted} numberOfLines={2} style={styles.note}>
          “{note}”
        </T>
      ) : null}

      <View style={styles.footer}>
        <T size={12} color={colors.inkFaint} numberOfLines={1} style={{ flexShrink: 1 }}>
          {byline ? `${byline} · ` : ''}
          {formatDateTime(timestamp)}
        </T>
        {inDrive ? (
          <View style={styles.inDrive}>
            <IconCloud size={12} stroke={colors.successText} />
            <T size={12} weight={600} color={colors.successText}>
              In Drive
            </T>
          </View>
        ) : null}
      </View>
    </View>
  )
}

/** Compact glass row for a bill in cross-project lists. */
export function BillRow({
  bill,
  to,
  showThumb = false,
  showUploader = false,
}: {
  bill: AdminDelivery
  to: Href
  showThumb?: boolean
  showUploader?: boolean
}) {
  const unnamed = unnamedBill(bill.readingState)
  const mismatch = bill.ordered != null && bill.delivered != null && bill.ordered !== bill.delivered
  return (
    <Tap onPress={() => router.push(to)} style={[glass, styles.row]}>
      {showThumb ? (
        <View style={styles.rowThumb}>{bill.photoUrl ? <AuthImage src={bill.photoUrl} /> : null}</View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0, paddingLeft: showThumb ? 0 : 4 }}>
        <T size={14.5} weight={600} numberOfLines={1}>
          {bill.vendor || unnamed.vendor}
        </T>
        <T size={12.5} color={colors.inkMuted} numberOfLines={1} style={{ marginTop: 1 }}>
          {bill.project.code} · {bill.item || unnamed.item}
        </T>
        <View style={styles.rowMeta}>
          <T size={12} color={colors.inkFaint} numberOfLines={1} style={{ flexShrink: 1 }}>
            {showUploader && bill.uploadedBy ? `${bill.uploadedBy} · ` : ''}
            {formatDateTime(bill.uploadedAt)}
          </T>
          {bill.driveFileId ? <IconCloud size={11} stroke={colors.successText} /> : null}
        </View>
        <BillTags billType={bill.billType} priority={bill.paymentPriority} />
      </View>
      <View style={styles.rowRight}>
        <StatusBadge status={bill.status} />
        <T size={12} weight={600} color={mismatch ? colors.warningText : colors.inkMuted}>
          Qty {formatQty(bill.delivered)}
          {bill.ordered != null ? ` / ${formatQty(bill.ordered)}` : ''}
        </T>
      </View>
    </Tap>
  )
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radii.full,
    paddingLeft: 8,
    paddingRight: 10,
    paddingVertical: 3,
    flexShrink: 0,
  },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  summaryTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 10 },
  statLabel: { textTransform: 'uppercase', letterSpacing: 0.2 },
  note: { fontFamily: fonts.italic, marginTop: 8 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: edge(0.8),
  },
  inDrive: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, paddingRight: 14, borderRadius: radii.card },
  rowThumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: colors.cameraBg,
    overflow: 'hidden',
    ...ring(1, edge(0.7)),
  },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  rowRight: { alignItems: 'flex-end', gap: 4, flexShrink: 0 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radii.full, paddingHorizontal: 8, paddingVertical: 1 },
})
