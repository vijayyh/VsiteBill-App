import { usePathname } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { updateNow, useAppUpdate } from '../lib/appUpdate'
import { useServerUnreachable } from '../lib/serverStatus'
import { colors, line, radii, ring, shadowSoft } from '../lib/theme'
import { IconClose } from './icons'
import { T } from './T'
import { PrimaryButton, Tap } from './ui'

// Only on each role's first screen, so it never covers a form or a Send button. (The website updates
// by itself: frontend/src/components/UpdateBanner.tsx.)
const HOMES = ['/supervisor', '/accountant', '/admin']

export function UpdateBanner() {
  const insets = useSafeAreaInsets()
  const path = usePathname()
  const { release, step, percent } = useAppUpdate()
  const unreachable = useServerUnreachable()
  const [dismissed, setDismissed] = useState(0)
  if (!release || dismissed === release.versionCode || unreachable || !HOMES.includes(path)) return null
  const busy = step === 'downloading'
  return (
    <View accessibilityLiveRegion="polite" style={[styles.card, { bottom: 104 + insets.bottom }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={15} weight={600}>
          New version {release.version}
        </T>
        <T size={13} lh={1.375} color={step === 'failed' ? colors.warningText : colors.inkMuted} style={{ marginTop: 2 }}>
          {updateText(step, percent, release.size, release.notes)}
        </T>
        {busy ? (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${percent}%` }]} />
          </View>
        ) : null}
      </View>
      {busy ? null : (
        <PrimaryButton onPress={() => void updateNow()} style={styles.button}>
          <T size={14} weight={600} color={colors.white}>
            {step === 'ready' ? 'Install' : step === 'failed' ? 'Continue' : 'Update'}
          </T>
        </PrimaryButton>
      )}
      <Tap onPress={() => setDismissed(release.versionCode)} accessibilityLabel="Not now" hitSlop={10} style={styles.close}>
        <IconClose size={16} stroke={colors.inkMuted} />
      </Tap>
    </View>
  )
}

/** One line on where the update stands; also used on the Profile screen. */
export function updateText(step: ReturnType<typeof useAppUpdate>['step'], percent: number, size: number, notes = '') {
  if (step === 'downloading') return `Downloading… ${percent}%`
  if (step === 'failed') return 'The download stopped. It continues from there.'
  if (step === 'ready') return notes || 'Downloaded. Bills on this phone are kept.'
  return `${notes ? `${notes} ` : ''}${Math.round(size / 1024 / 1024)} MB`
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 16,
    paddingRight: 10,
    paddingVertical: 12,
    borderRadius: radii.card,
    backgroundColor: colors.card,
    ...ring(1, line(0.08)),
    boxShadow: shadowSoft,
  },
  button: { paddingHorizontal: 16, paddingVertical: 10 },
  close: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  track: { height: 5, borderRadius: 3, backgroundColor: line(0.1), marginTop: 8, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3, backgroundColor: colors.accentInk },
})
