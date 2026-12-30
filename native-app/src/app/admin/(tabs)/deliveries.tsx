import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { AdminShell } from '../../../components/AdminShell'
import { AuthImage } from '../../../components/AuthImage'
import { BillSummary, StatusBadge } from '../../../components/bills'
import { BillViewItem, ListToolbar, MatchedTabs } from '../../../components/BillViews'
import { IconBill } from '../../../components/icons'
import { PagesBadge, PhotoViewer } from '../../../components/PhotoViewer'
import { T } from '../../../components/T'
import { EmptyState, FilterTabs, SearchField, Tap, type TabOption } from '../../../components/ui'
import { useApiGet } from '../../../lib/api'
import { billPages, unnamedBill } from '../../../lib/bill'
import { billRows, ROW_GAP, useListView } from '../../../lib/listView'
import { billNumber, EMPTY_PART, inMatchedPart, type MatchedPart } from '../../../lib/matched'
import { STATUS_META } from '../../../lib/status'
import { colors, edge, glass, radii, ring } from '../../../lib/theme'
import type { AdminDelivery, DeliveryStatus } from '../../../lib/types'

// Same as the web app's admin Bills tab (frontend/src/screens/admin/Deliveries.tsx).
type Filter = 'ALL' | DeliveryStatus

export default function AdminDeliveries() {
  const { data, loading, refresh, refreshing } = useApiGet<{ deliveries: AdminDelivery[] }>('/api/admin/deliveries')
  const [viewerSrc, setViewerSrc] = useState<string[] | null>(null)
  const [filter, setFilter] = useState<Filter>('ALL')
  const [part, setPart] = useState<MatchedPart>('todo')
  const [listView, setListView] = useListView()
  const [query, setQuery] = useState('')

  const bills = data?.deliveries ?? []
  const q = query.trim().toLowerCase()
  const visible = bills.filter(
    (b) =>
      (filter === 'ALL' || (filter === 'MATCHED' ? inMatchedPart(b, part) : b.status === filter)) &&
      (!q || [b.vendor, b.item, b.poNumber ?? '', b.project.code, b.project.name, b.uploadedBy ?? '', billNumber(b)].some((s) => s.toLowerCase().includes(q))),
  )
  // Matched, but nothing in this part (while the other part has some).
  const emptyPart = filter === 'MATCHED' && !q && bills.some((b) => b.status === 'MATCHED') ? EMPTY_PART[part] : null
  const tabs: TabOption<Filter>[] = [
    { key: 'ALL', label: 'All', count: data ? bills.length : undefined },
    ...(['PENDING', 'REVIEW', 'MATCHED'] as const).map((s) => ({
      key: s,
      label: STATUS_META[s].label,
      count: data ? bills.filter((b) => b.status === s).length : undefined,
      dot: STATUS_META[s].dot,
    })),
  ]

  return (
    <AdminShell title="Bills" subtitle="Every bill, across all projects" refreshing={refreshing} onRefresh={refresh}>
      <SearchField value={query} onChange={setQuery} placeholder="Search vendor, PO, project or supervisor" />
      <View style={{ marginHorizontal: -20, marginTop: 12 }}>
        <FilterTabs tabs={tabs} value={filter} onChange={setFilter} />
      </View>

      {filter === 'MATCHED' ? (
        <View style={{ marginTop: 12 }}>
          <MatchedTabs bills={data ? bills : null} value={part} onChange={setPart} />
        </View>
      ) : null}
      <View style={{ marginTop: 12 }}>
        <ListToolbar count={data ? visible.length : undefined} view={listView} onChange={setListView} />
      </View>

      <View style={{ gap: ROW_GAP[listView], marginTop: 12 }}>
        {loading ? (
          <T size={15} lh={20 / 14} color={colors.inkMuted} style={{ textAlign: 'center', marginTop: 16 }}>
            Loading bills…
          </T>
        ) : null}
        {data && visible.length === 0 ? <EmptyState icon={IconBill} title={q ? 'No bills match your search' : emptyPart ? emptyPart.title : 'No bills here yet'} body={emptyPart?.body} /> : null}
        {listView !== 'list'
          ? billRows(visible, listView).map((row) => (
              <View key={row[0].id} style={{ flexDirection: 'row', gap: ROW_GAP[listView] }}>
                {row.map((bill) => (
                  <View key={bill.id} style={{ flex: 1, minWidth: 0 }}>
                    <BillViewItem
                      view={listView}
                      bill={bill}
                      code={bill.project.code}
                      to={{ pathname: '/admin/projects/[projectId]/review/[deliveryId]', params: { projectId: bill.projectId, deliveryId: String(bill.id) } }}
                    />
                  </View>
                ))}
                {/* The last one keeps its half of the row. */}
                {row.length === 1 && listView !== 'small' ? <View style={{ flex: 1 }} /> : null}
              </View>
            ))
          : visible.map((bill) => (
          <View key={bill.id} style={[glass, styles.card]}>
            <Tap onPress={() => bill.photoUrl && setViewerSrc(billPages(bill))} accessibilityLabel="View bill photo" style={styles.thumb}>
              {bill.photoUrl ? <AuthImage src={bill.photoUrl} /> : null}
              <PagesBadge count={billPages(bill).length} />
            </Tap>
            <Tap
              onPress={() =>
                router.push({ pathname: '/admin/projects/[projectId]/review/[deliveryId]', params: { projectId: bill.projectId, deliveryId: String(bill.id) } })
              }
              accessibilityLabel={`Open the bill from ${bill.vendor || 'unknown vendor'}`}
              style={{ flex: 1, minWidth: 0 }}
            >
              <BillSummary
                billType={bill.billType}
                priority={bill.paymentPriority}
                vendor={bill.vendor}
                readingState={bill.readingState}
                item={`${bill.project.code} · ${bill.item || unnamedBill(bill.readingState).item}`}
                badge={<StatusBadge status={bill.status} />}
                delivered={bill.delivered}
                ordered={bill.ordered}
                poNumber={bill.poNumber}
                note={bill.note}
                byline={bill.uploadedBy}
                timestamp={bill.uploadedAt}
                inDrive={!!bill.driveFileId}
                numbered={bill}
              />
            </Tap>
          </View>
        ))}
      </View>

      <PhotoViewer src={viewerSrc} onClose={() => setViewerSrc(null)} />
    </AdminShell>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.card, flexDirection: 'row', gap: 12, padding: 12 },
  thumb: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: colors.cameraBg,
    overflow: 'hidden',
    ...ring(1, edge(0.7)),
  },
})
