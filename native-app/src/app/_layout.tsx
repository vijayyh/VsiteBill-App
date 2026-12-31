import {
  Inter_400Regular,
  Inter_400Regular_Italic,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter'
import { router, Stack, type Href } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { CrashCard } from '../components/CrashCard'
import { StatusBand } from '../components/Screen'
import { ServerNotice } from '../components/ServerNotice'
import { SplashIntro } from '../components/SplashIntro'
import { UpdateBanner } from '../components/UpdateBanner'
import { followPhoneTheme, quickRestart } from '../lib/appearance'
import { useUpdateChecks } from '../lib/appUpdate'
import { markIntroDone } from '../lib/flags'
import { recoverPhoto } from '../lib/drafts'
import { useAutoFlushOfflineQueue } from '../lib/offlineQueue'
import { SessionProvider, useSession } from '../lib/session'
import { wakeOnResume } from '../lib/splash'
import { colors } from '../lib/theme'

// Keep the native splash up until the fonts and the saved login are loaded; the animated intro
// (SplashIntro) then takes over from it seamlessly and hides it.
void SplashScreen.preventAutoHideAsync()

// If a screen crashes, Expo Router shows this instead of the app freezing (components/CrashCard).
export { CrashCard as ErrorBoundary }

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_400Regular_Italic,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  })
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SessionProvider>
          <App fontsLoaded={fontsLoaded} />
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

function App({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { ready } = useSession()
  useAutoFlushOfflineQueue()
  useUpdateChecks()
  // A photo taken just as Android closed the app (10: the most pages a bill can have).
  useEffect(() => void recoverPhoto(10), [])
  useEffect(() => wakeOnResume(), [])
  useEffect(() => followPhoneTheme(), [])

  // The opening animation, except when the app restarts to repaint after a change of theme.
  const [intro, setIntro] = useState(!quickRestart)
  const introDone = useCallback(() => {
    setIntro(false)
    markIntroDone()
  }, [])
  const show = fontsLoaded && ready
  useEffect(() => {
    if (!(show && quickRestart)) return
    markIntroDone()
    void SplashScreen.hideAsync().catch(() => {})
    // Back on the screen the look was changed from (the router has mounted by the next frame).
    const to = quickRestart.returnTo
    if (to) requestAnimationFrame(() => router.navigate(to as Href))
  }, [show])

  if (!show) return null
  return (
    <View style={{ flex: 1, backgroundColor: colors.pageTop }}>
      <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }} />
      <StatusBand />
      <ServerNotice />
      <UpdateBanner />
      {intro ? <SplashIntro onDone={introDone} /> : null}
      <StatusBar style="light" />
    </View>
  )
}
