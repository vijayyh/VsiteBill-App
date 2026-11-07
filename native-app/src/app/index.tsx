import { Redirect, router } from 'expo-router'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated'
import { Screen } from '../components/Screen'
import { T } from '../components/T'
import { Tap } from '../components/ui'
import { WelcomeArt } from '../components/WelcomeArt'
import { useIntroDone } from '../lib/flags'
import { useSession } from '../lib/session'
import { colors, shadowSoft } from '../lib/theme'

/** The opening screen whenever the app opens logged out, leading to the login page (back returns
 *  here). Logged-in users skip straight past it to their home screen. */
export default function Welcome() {
  const { user } = useSession()
  const insets = useSafeAreaInsets()
  // Its animation waits for the opening one (SplashIntro) to finish, so it's seen.
  const play = useIntroDone()

  if (user) return <Redirect href={`/${user.role}`} />

  return (
    <Screen>
      <ScrollView contentContainerStyle={[styles.page, { paddingBottom: 24 + insets.bottom }]}>
        {/* Tapping the picture skips straight to the login page (for anyone who's seen it before). */}
        <Pressable onPress={() => router.push('/login')} accessibilityRole="button" accessibilityLabel="Skip to log in" style={styles.card}>
          <View style={styles.art}>
            <WelcomeArt play={play} />
          </View>
          <Animated.View key={`text-${play}`} entering={play ? FadeInDown.delay(1700).duration(600) : undefined} style={[styles.cardText, !play && styles.hidden]}>
            <T size={30} weight={700} lh={1.1} color={colors.white}>
              Every bill,{'\n'}checked on site.
            </T>
            <T size={15} lh={1.625} color="rgba(255,255,255,0.8)" style={{ marginTop: 12 }}>
              Photograph delivery bills even without signal. The office matches them against purchase orders, and every
              bill is archived by project.
            </T>
          </Animated.View>
        </Pressable>

        <Animated.View key={`cta-${play}`} entering={play ? FadeInDown.delay(1900).duration(600) : undefined} style={!play && styles.hidden}>
          <Tap
            press="scale"
            onPress={() => {
            router.push('/login')
          }}
          style={styles.cta}
        >
          <T size={16} weight={600} color={colors.white}>
            Get started
          </T>
        </Tap>
        </Animated.View>
        <Animated.View key={`foot-${play}`} entering={play ? FadeIn.delay(2000).duration(500) : undefined} style={[styles.footer, !play && styles.hidden]}>
          <T size={14} color={colors.inkMuted}>
            Already have an account?{' '}
          </T>
          <Tap
            onPress={() => {
              router.push('/login')
            }}
            hitSlop={8}
          >
            <T size={14} weight={600}>
              Log in
            </T>
          </Tap>
        </Animated.View>
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 16 },
  card: { flexGrow: 1, borderRadius: 28, overflow: 'hidden', backgroundColor: colors.brand, boxShadow: shadowSoft },
  art: { flexGrow: 1, minHeight: 260, overflow: 'hidden' },
  cardText: { paddingHorizontal: 24, paddingBottom: 28, paddingTop: 20 },
  cta: { marginTop: 20, paddingVertical: 16, borderRadius: 999, backgroundColor: colors.solid, alignItems: 'center' },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 14 },
  hidden: { opacity: 0 },
})
