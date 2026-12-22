import { Image } from 'expo-image'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { deleteDraft, useDrafts, type BillDraft } from '../lib/drafts'
import { formatDateTime } from '../lib/format'
import { useSession } from '../lib/session'
import { colors, edge, glass, radii, ring } from '../lib/theme'
import { PagesBadge } from './PhotoViewer'
import { T } from './T'
import { PrimaryButton, SecondaryButton } from './ui'

// Same as the web app's frontend/src/components/UnfinishedBills.tsx.

/** Delete, asked twice: the first tap turns it into "Yes, delete" for a few seconds. */
export function DeleteButton({ onDelete }: { onDelete: () => void }) {
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    if (!asking) return
    const timer = setTimeout(() => setAsking(false), 4000)
    return () => clearTimeout(timer)
  }, [asking])
  return (
    <SecondaryButton onPress={() => (asking ? onDelete() : setAsking(true))} style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
      <T size={14} weight={600} color={asking ? colors.danger : colors.ink}>
        {asking ? 'Yes, delete' : 'Delete'}
      </T>
    </SecondaryButton>
  )
}

function UnfinishedCard({ draft }: { draft: BillDraft }) {
  return (
    <View style={[glass, styles.card]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={styles.thumb}>
          <Image source={{ uri: draft.pages[0]?.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          <PagesBadge count={draft.pages.length} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={13} weight={600} color={colors.warningText}>
            Unfinished bill · not sent
          </T>
          <T size={16} weight={600} numberOfLines={1}>
            {draft.fields.vendor.trim() || 'Bill photo'}
          </T>
          <T size={12.5} color={colors.inkMuted}>
            Saved {formatDateTime(draft.savedAt)}
          </T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <PrimaryButton
          onPress={() =>
            router.push({
              pathname: '/supervisor/projects/[projectId]/details',
              params: { projectId: draft.projectId, draftId: draft.id },
            })
          }
          style={{ flex: 1, paddingVertical: 10 }}
        >
          <T size={14} weight={600} color={colors.white}>
            Continue
          </T>
        </PrimaryButton>
        <DeleteButton onDelete={() => void deleteDraft(draft.id)} />
      </View>
    </View>
  )
}

/** Bills started but not sent (the app closed, or the supervisor went back). Nothing when none. */
export function UnfinishedBills({ projectId, style }: { projectId?: string; style?: StyleProp<ViewStyle> }) {
  const { user } = useSession()
  const drafts = useDrafts(user?.id, projectId)
  if (drafts.length === 0) return null
  return (
    <View style={[{ gap: 10 }, style]}>
      {drafts.map((draft) => (
        <UnfinishedCard key={draft.id} draft={draft} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.card, padding: 12 },
  thumb: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: colors.cameraBg,
    overflow: 'hidden',
    ...ring(1, edge(0.7)),
  },
})
