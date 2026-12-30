import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native'
import { BillRow } from '../../../components/bills'
import { useTabBarSpace } from '../../../components/BottomNav'
import { AppHeader } from '../../../components/headers'
import { IconAlertTriangle, IconBill, IconCheck, IconClock, IconFolder } from '../../../components/icons'
import { ProjectCard } from '../../../components/projects'
import { Screen } from '../../../components/Screen'
import { T } from '../../../components/T'
import { UnfinishedBills } from '../../../components/UnfinishedBills'
import { EmptyState, SectionTitle, StatTile } from '../../../components/ui'
import { useApiGet } from '../../../lib/api'
import { useQueuedUploads } from '../../../lib/offlineQueue'
import { colors } from '../../../lib/theme'
import type { AdminDelivery, Project } from '../../../lib/types'

// Same as the web app's supervisor Home (frontend/src/screens/supervisor/Dashboard.tsx).
export default function SupervisorHome() {
  const space = useTabBarSpace()
  const { width } = useWindowDimensions()
  const projects = useApiGet<{ projects: Project[] }>('/api/projects')
  const billsQuery = useApiGet<{ deliveries: AdminDelivery[] }>('/api/deliveries')
  const queued = useQueuedUploads()

  const bills = billsQuery.data?.deliveries ?? []
  const today = new Date().toDateString()
  // Not fetched yet (no signal, say): a dash, not a zero.
  const count = (of: (b: AdminDelivery) => boolean) => (billsQuery.data ? bills.filter(of).length : '–')
  const sentToday = count((b) => new Date(b.uploadedAt).toDateString() === today)
  const flagged = count((b) => b.status === 'REVIEW')
  const countFor = (projectId: string) => count((b) => b.projectId === projectId)
  // The web's w-[78%] is 78% of the row inside its 20 px side padding.
  const cardWidth = Math.round((width - 40) * 0.78)

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ paddingBottom: space }}
        refreshControl={
          <RefreshControl
            refreshing={projects.refreshing || billsQuery.refreshing}
            onRefresh={() => {
              projects.refresh()
              billsQuery.refresh()
            }}
            colors={[colors.accent]}
          />
        }
      >
        <AppHeader />

        <View style={{ paddingHorizontal: 20, flexDirection: 'row', gap: 10 }}>
          <StatTile value={sentToday} label="Sent today" to="/supervisor/bills?show=today" icon={IconCheck} tint={{ bg: colors.successBg, fg: colors.successText }} />
          <StatTile value={queued.length} label="Waiting for signal" to="/supervisor/bills?show=waiting" icon={IconClock} tint={{ bg: colors.warningBg, fg: colors.warningText }} />
          <StatTile value={flagged} label="Flagged by office" to="/supervisor/bills?show=flagged" icon={IconAlertTriangle} tint={{ bg: colors.infoBg, fg: colors.infoText }} />
        </View>

        <UnfinishedBills style={{ paddingHorizontal: 20, marginTop: 24 }} />

        <View style={{ paddingHorizontal: 20, marginTop: 24 }}>
          <SectionTitle title="Your projects" />
          {projects.loading ? (
            <T size={15} lh={20 / 14} color={colors.inkMuted}>
              Loading projects…
            </T>
          ) : null}
          {projects.error ? (
            <T size={15} lh={20 / 14} color={colors.warningText}>
              {projects.error}
            </T>
          ) : null}
          {projects.data && projects.data.projects.length === 0 ? (
            <EmptyState
              icon={IconFolder}
              title="No projects assigned yet"
              body="Ask your admin to add you to your site's project. Bills you've already sent stay in My bills."
            />
          ) : null}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={cardWidth + 12}
          decelerationRate="fast"
          contentContainerStyle={{ gap: 12, paddingHorizontal: 20, paddingBottom: 8 }}
        >
          {projects.data?.projects.map((project) => (
            <ProjectCard
              key={project.id}
              to={`/supervisor/projects/${project.id}`}
              code={project.code}
              name={project.name}
              accent={project.accent}
              style={{ width: cardWidth }}
              footer={
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <T size={13} color={colors.inkMuted}>
                    <T size={13} weight={600}>
                      {countFor(project.id)}
                    </T>{' '}
                    bills from you
                  </T>
                  <T size={13} weight={600} color={colors.accentInk}>
                    Open →
                  </T>
                </View>
              }
            />
          ))}
        </ScrollView>

        <View style={{ paddingHorizontal: 20, marginTop: 20 }}>
          <SectionTitle title="Recent bills" to="/supervisor/bills" />
          {!billsQuery.data ? (
            <T size={15} lh={20 / 14} color={colors.inkMuted}>
              Loading bills…
            </T>
          ) : bills.length === 0 ? (
            <EmptyState icon={IconBill} title="No bills yet" body="Bills you send will appear here. Tap the camera button to add your first one." />
          ) : (
            <View style={{ gap: 10 }}>
              {bills.slice(0, 4).map((bill) => (
                <BillRow key={bill.id} bill={bill} to={`/supervisor/projects/${bill.projectId}`} />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </Screen>
  )
}
