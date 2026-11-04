import { router, type ErrorBoundaryProps } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useContext, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { clay, colors, glass, isDark, pageBackground } from '../lib/theme'
import { IconAlertTriangle } from './icons'
import { T } from './T'
import { PrimaryButton, SecondaryButton, Tap } from './ui'

// Same as the web app's crash card (frontend/src/components/CrashGuard.tsx): if a screen hits an
// unexpected error, this shows instead of the app freezing or closing. Used as Expo Router's
// ErrorBoundary (app/_layout.tsx). Bills waiting for signal are stored on the phone (offline
// queue), so nothing here can lose them. It mustn't rely on the app's providers (session etc.).

export function CrashCard({ error, retry }: ErrorBoundaryProps) {
  // Read without the hook: a crash high up can leave no safe-area provider (the hook would throw).
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 24, bottom: 24 }
  const [details, setDetails] = useState(false)
  return (
    <View style={[styles.page, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]} accessibilityRole="alert">
      {/* No brand band behind the status bar here, so its icons follow the page. */}
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={[glass, styles.card]}>
        <View style={[clay, styles.icon]}>
          <IconAlertTriangle size={24} stroke={colors.warningText} />
        </View>
        <T size={18} weight={700} style={{ marginTop: 16, textAlign: 'center' }}>
          Something went wrong
        </T>
        <T size={13} lh={1.6} color={colors.inkMuted} style={{ marginTop: 6, textAlign: 'center' }}>
          This screen hit a problem. Bills waiting for signal are safe on this phone. Try again, or go back to the home
          screen.
        </T>
        <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 20 }}>
          <PrimaryButton onPress={() => void retry()} style={{ paddingVertical: 12 }}>
            <T size={14} weight={700} color={colors.white}>
              Try again
            </T>
          </PrimaryButton>
          <SecondaryButton
            onPress={() => {
              // The start screen sends a logged-in user on to their home screen.
              router.replace('/')
              void retry()
            }}
            style={{ paddingVertical: 12 }}
          >
            <T size={14} weight={600}>
              Go to home
            </T>
          </SecondaryButton>
        </View>
        <Tap onPress={() => setDetails((v) => !v)} hitSlop={8} style={{ marginTop: 16 }}>
          <T size={11.5} color={colors.inkFaint}>
            {details ? 'Hide details' : 'Details for the office'}
          </T>
        </Tap>
        {details ? (
          <T size={11.5} color={colors.inkMuted} style={{ marginTop: 8, alignSelf: 'stretch' }}>
            {error.message || String(error)}
          </T>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, experimental_backgroundImage: pageBackground, backgroundColor: colors.pageTop },
  card: { borderRadius: 24, padding: 24, alignItems: 'center' },
  icon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
})
