import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { FlatList, Linking, RefreshControl, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AuthImage } from '../../../../components/AuthImage'
import { BillSummary, StatusBadge } from '../../../../components/bills'
import { BillViewItem, ListToolbar, MatchedTabs } from '../../../../components/BillViews'
import { IconBill, IconCloud } from '../../../../components/icons'
import { PagesBadge, PhotoViewer } from '../../../../components/PhotoViewer'
import { HeroPill, ProjectHero } from '../../../../components/projects'
import { Screen } from '../../../../components/Screen'
import { T } from '../../../../components/T'
import { EmptyState, FilterTabs, ItemIn, type TabOption, Tap } from '../../../../components/ui'
import { useApiGet } from '../../../../lib/api'
import { billPages } from '../../../../lib/bill'
import { billRows, ROW_GAP, useListView } from '../../../../lib/listView'
import { EMPTY_PART, inMatchedPart, type MatchedPart } from '../../../../lib/matched'
import { STATUS_META } from '../../../../lib/status'
import { colors, edge, glass, radii, ring } from '../../../../lib/theme'
import type { Delivery, DeliveryStatus, OfficeDrive, Project } from '../../../../lib/types'

// Same as the web app's project gallery (frontend/src/screens/accountant/ProjectGallery.tsx).
type Filter = 'ALL' | DeliveryStatus

const EMPTY: Record<Filter, { title: string; body: string }> = {
  ALL: { title: 'No bills yet', body: 'Bills supervisors send for this project will appear here.' },
  PENDING: { title: 'Nothing pending', body: 'Every bill for this project has been reviewed.' },
  REVIEW: { title: 'No flagged bills', body: 'Bills you flag for follow-up stay here until they’re matched.' },
  MATCHED: { title: 'No matched bills yet', body: 'Every bill you match stays here permanently.' },
}

function BillCard({ delivery, projectId, onViewPhoto }: { delivery: Delivery; projectId: string; onViewPhoto: (pages: string[]) => void }) {
  const pages = billPages(delivery)
  return (
    <View style={[glass, styles.card]}>
      <Tap onPress={() => pages.length > 0 && onViewPhoto(pages)} accessibilityLabel="View bill photo" style={styles.thumb}>
        {delivery.photoUrl ? <AuthImage src={delivery.photoUrl} /> : null}
        <PagesBadge count={pages.length} />
      </Tap>
      <Tap onPress={() => router.push(`/accountant/projects/${projectId}/review/${delivery.id}`)} style={{ flex: 1, minWidth: 0 }}>
        <BillSummary
          billType={delivery.billType}
          priority={delivery.paymentPriority}
          vendor={delivery.vendor}
          readingState={delivery.readingState}
          item={delivery.item}
          badge={<StatusBadge status={delivery.status} />}
          delivered={delivery.delivered}
          ordered={delivery.ordered}
          poNumber={delivery.poNumber}
          note={delivery.note}
          byline={delivery.uploadedBy}
          timestamp={delivery.uploadedAt}
          inDrive={!!delivery.driveFileId}
          numbered={delivery}
        />
      </Tap>
    </View>
  )
}

export default function ProjectGallery() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>()
  const insets = useSafeAreaInsets()
  const projectQuery = useApiGet<{ project: Project }>(`/api/projects/${projectId}`)
  const deliveries = useApiGet<{ deliveries: Delivery[] }>(`/api/projects/${projectId}/deliveries`)
  const { data: drive } = useApiGet<OfficeDrive>('/api/office/drive')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [part, setPart] = useState<MatchedPart>('todo')
  const [listView, setListView] = useListView()
  const [viewerSrc, setViewerSrc] = useState<string[] | null>(null)

  if (projectQuery.error) return <Redirect href="/accountant" />
  const project = projectQuery.data?.project
  const all = deliveries.data?.deliveries ?? []
  // Not fetched yet: no numbers, rather than zeros.
  const known = !!deliveries.data
  const projectFolderUrl = drive?.projectFolderUrls?.[projectId]

  const countOf = (status: DeliveryStatus) => all.filter((d) => d.status === status).length
  const visible = filter === 'ALL' ? all : all.filter((d) => (filter === 'MATCHED' ? inMatchedPart(d, part) : d.status === filter))
  // Matched, but nothing in this part (while the other part has some).
  const empty = filter === 'MATCHED' && countOf('MATCHED') > 0 ? EMPTY_PART[part] : EMPTY[filter]
  const tabs: TabOption<Filter>[] = [
    { key: 'ALL', label: 'All bills', count: known ? all.length : undefined },
    ...(['PENDING', 'REVIEW', 'MATCHED'] as const).map((status) => ({
      key: status,
      label: STATUS_META[status].label,
      count: known ? countOf(status) : undefined,
      dot: STATUS_META[status].dot,
    })),
  ]
  const back = () => (router.canGoBack() ? router.back() : router.replace('/accountant/projects'))

  return (
    <Screen>
      <FlatList
        data={billRows(visible, listView)}
        keyExtractor={(row) => `${listView}-${row[0].id}`}
        contentContainerStyle={{ paddingBottom: 32 + insets.bottom }}
        refreshControl={<RefreshControl refreshing={deliveries.refreshing} onRefresh={deliveries.refresh} colors={[colors.accent]} />}
        ListHeaderComponent={
          <View>
            <ProjectHero
              onBack={back}
              code={project?.code}
              name={project?.name}
              accent={project?.accent}
              action={
                projectFolderUrl ? (
                  <HeroPill onPress={() => void Linking.openURL(projectFolderUrl)} accessibilityLabel="Open this project's folder in Google Drive (view-only)">
                    <IconCloud size={13} stroke={colors.white} />
                    <T size={13} weight={600} color={colors.white}>
                      Drive ↗
                    </T>
                  </HeroPill>
                ) : null
              }
              stats={[
                { value: known ? countOf('PENDING') : '–', label: STATUS_META.PENDING.label },
                { value: known ? countOf('REVIEW') : '–', label: STATUS_META.REVIEW.label },
                { value: known ? countOf('MATCHED') : '–', label: STATUS_META.MATCHED.label },
              ]}
            />
            <View style={{ marginTop: 16, marginBottom: 12 }}>
              <FilterTabs tabs={tabs} value={filter} onChange={setFilter} />
            </View>
            {filter === 'MATCHED' ? (
              <View style={{ paddingHorizontal: 20, marginBottom: 12 }}>
                <MatchedTabs bills={known ? all : null} value={part} onChange={setPart} />
              </View>
            ) : null}
            <View style={{ paddingHorizontal: 20, marginBottom: 12 }}>
              <ListToolbar count={known ? visible.length : undefined} view={listView} onChange={setListView} />
            </View>
            {deliveries.loading ? (
              <T size={15} lh={20 / 14} color={colors.inkMuted} style={{ textAlign: 'center', marginTop: 16 }}>
                Loading bills…
              </T>
            ) : null}
            {known && visible.length === 0 ? (
              <View style={{ paddingHorizontal: 20 }}>
                <EmptyState icon={IconBill} title={empty.title} body={empty.body} />
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item: row, index }) => (
          <ItemIn index={index} style={{ paddingHorizontal: 20, marginBottom: ROW_GAP[listView], flexDirection: 'row', gap: ROW_GAP[listView] }}>
            {row.map((bill) => (
              <View key={bill.id} style={{ flex: 1, minWidth: 0 }}>
                {listView === 'list' ? (
                  <BillCard delivery={bill} projectId={projectId} onViewPhoto={setViewerSrc} />
                ) : (
                  <BillViewItem view={listView} bill={bill} to={`/accountant/projects/${projectId}/review/${bill.id}`} />
                )}
              </View>
            ))}
            {/* The last one keeps its half of the row. */}
            {row.length === 1 && (listView === 'large' || listView === 'tiles') ? <View style={{ flex: 1 }} /> : null}
          </ItemIn>
        )}
      />
      <PhotoViewer src={viewerSrc} onClose={() => setViewerSrc(null)} />
    </Screen>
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
