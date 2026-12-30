import { router, type Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { billPages, formatMoney, unnamedBill } from '../lib/bill'
import { formatQty } from '../lib/format'
import { LIST_VIEWS, type ListView } from '../lib/listView'
import { inMatchedPart, MATCHED_PARTS, type MatchedPart } from '../lib/matched'
import { STATUS_META } from '../lib/status'
import { colors, edge, glass, radii, ring } from '../lib/theme'
import type { Delivery } from '../lib/types'
import { AuthImage } from './AuthImage'
import { BillNumber, PayTag, StatusBadge } from './bills'
import { IconGrid, IconViewList, IconViewSmall, IconViewTiles, type Icon } from './icons'
import { PagesBadge } from './PhotoViewer'
import { T } from './T'
import { PageTabs, Tap } from './ui'

// Native version of the web app's frontend/src/components/BillViews.tsx.

/** The Matched tab's two parts, with how many bills are in each. */
export function MatchedTabs({ bills, value, onChange }: { bills: Delivery[] | null; value: MatchedPart; onChange: (part: MatchedPart) => void }) {
  return (
    <PageTabs
      tabs={MATCHED_PARTS.map((part) => ({ ...part, count: bills?.filter((b) => inMatchedPart(b, part.key)).length }))}
      value={value}
      onChange={onChange}
    />
  )
}

const VIEW_ICONS: Record<ListView, Icon> = { list: IconViewList, large: IconGrid, tiles: IconViewTiles, small: IconViewSmall }

/** How many bills are listed, and the views to pick from. */
export function ListToolbar({ count, view, onChange }: { count?: number; view: ListView; onChange: (view: ListView) => void }) {
  return (
    <View style={s.toolbar}>
      <T size={13} weight={600} color={colors.inkMuted} style={{ marginLeft: 4 }}>
        {count === undefined ? '' : `${count} ${count === 1 ? 'bill' : 'bills'}`}
      </T>
      <View accessibilityRole="radiogroup" accessibilityLabel="View" style={[glass, s.switch]}>
        {LIST_VIEWS.map(({ key, label }) => {
          const IconC = VIEW_ICONS[key]
          const active = key === view
          return (
            <Tap
              key={key}
              onPress={() => onChange(key)}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: active }}
              hitSlop={{ top: 6, bottom: 6 }}
              style={[s.switchButton, { backgroundColor: active ? colors.accent : 'transparent' }]}
            >
              <IconC size={16} stroke={active ? colors.white : colors.inkMuted} />
            </Tap>
          )
        })}
      </View>
    </View>
  )
}

/** A bill in the views other than List (each list keeps its own cards for that one). */
export function BillViewItem({ view, bill, code, to }: {
  view: Exclude<ListView, 'list'>
  bill: Delivery
  /** The project's code, in lists across projects. */
  code?: string
  to: Href
}) {
  const unnamed = unnamedBill(bill.readingState)
  const vendor = bill.vendor || unnamed.vendor
  const item = [code, bill.item || unnamed.item].filter(Boolean).join(' · ')
  const amount = bill.totalAmount != null ? formatMoney(bill.totalAmount) : `Qty ${formatQty(bill.delivered)}`
  const status = STATUS_META[bill.status]
  const open = () => router.push(to)

  if (view === 'large')
    return (
      <Tap onPress={open} style={[glass, s.large]}>
        <View style={s.largePhoto}>
          {bill.photoUrl ? <AuthImage src={bill.photoUrl} /> : null}
          <PagesBadge count={billPages(bill).length} />
        </View>
        <View style={s.largeText}>
          <View style={s.line}>
            <BillNumber bill={bill} />
            <T size={14.5} weight={600} numberOfLines={1} style={s.shrink}>
              {vendor}
            </T>
          </View>
          <T size={12.5} color={colors.inkMuted} numberOfLines={1} style={{ marginTop: 2 }}>
            {item}
          </T>
          <T size={13} weight={600} numberOfLines={1} style={{ marginTop: 4, fontVariant: ['tabular-nums'] }}>
            {amount}
          </T>
          <View style={s.badges}>
            <StatusBadge status={bill.status} />
            <PayTag payment={bill.payment} />
          </View>
        </View>
      </Tap>
    )

  const state = (
    <T size={12} weight={600} color={status.text} numberOfLines={1} style={view === 'tiles' ? s.shrink : undefined}>
      {bill.payment?.payId ?? status.label}
    </T>
  )

  if (view === 'tiles')
    return (
      <Tap onPress={open} style={[glass, s.tile]}>
        <View style={s.tilePhoto}>{bill.photoUrl ? <AuthImage src={bill.photoUrl} /> : null}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={13.5} weight={600} numberOfLines={1}>
            {vendor}
          </T>
          <T size={12} color={colors.inkMuted} numberOfLines={1} style={{ marginTop: 1, fontVariant: ['tabular-nums'] }}>
            {amount}
          </T>
          <View style={[s.line, { marginTop: 2 }]}>
            <BillNumber bill={bill} />
            {state}
          </View>
        </View>
      </Tap>
    )

  return (
    <Tap onPress={open} style={[glass, s.small]}>
      <BillNumber bill={bill} />
      <T size={14} weight={600} numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
        {vendor}
      </T>
      <T size={12.5} color={colors.inkMuted} numberOfLines={1} style={{ fontVariant: ['tabular-nums'] }}>
        {amount}
      </T>
      {state}
    </Tap>
  )
}

const s = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  switch: { flexDirection: 'row', gap: 2, padding: 4, borderRadius: radii.full },
  switchButton: { width: 40, height: 32, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 },
  large: { borderRadius: radii.card, padding: 8 },
  largePhoto: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12, backgroundColor: colors.cameraBg, overflow: 'hidden', ...ring(1, edge(0.7)) },
  largeText: { paddingHorizontal: 4, paddingTop: 8, paddingBottom: 4 },
  tile: { borderRadius: radii.card, padding: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  tilePhoto: { width: 44, height: 44, borderRadius: 10, backgroundColor: colors.cameraBg, overflow: 'hidden', ...ring(1, edge(0.7)) },
  small: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
})
