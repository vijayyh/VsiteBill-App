import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useServerUnreachable } from '../lib/serverStatus'
import { colors, ring, shadowSoft } from '../lib/theme'
import { T } from './T'

/** Same as the web app (frontend/src/components/ServerNotice.tsx): shown while the screen's data can't
 *  be fetched, so an outage never looks like an empty list. (The phone doesn't tell us whether it's
 *  the signal or the server.) */
export function ServerNotice() {
  const insets = useSafeAreaInsets()
  if (!useServerUnreachable()) return null
  return (
    <View pointerEvents="none" accessibilityRole="alert" style={[styles.wrap, { bottom: 104 + insets.bottom }]}>
      <View style={styles.pill}>
        <T size={13.5} weight={600} color={colors.warningText} style={{ textAlign: 'center' }}>
          Can’t reach the server. Trying again…
        </T>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 20, right: 20, alignItems: 'center', zIndex: 9 },
  pill: {
    borderRadius: 999,
    backgroundColor: colors.warningBg,
    paddingHorizontal: 16,
    paddingVertical: 10,
    ...ring(1, colors.warningBorder),
    boxShadow: shadowSoft,
  },
})
