// "Try the demo" from the login screen: pick a role and go in with its shared demo account
// (web: screens/Demo.tsx).
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { IconBack, IconChevronRight, IconClipboardCheck, IconTruck, type Icon } from '../components/icons'
import { Screen } from '../components/Screen'
import { T } from '../components/T'
import { ItemIn, Notice, Tap } from '../components/ui'
import { DEMO_CREDENTIALS, useSession } from '../lib/session'
import { colors, glass, glassStrong, navyGradient, shadowSoft } from '../lib/theme'

type Role = 'supervisor' | 'accountant'

const ROLES: { role: Role; title: string; body: string; icon: Icon }[] = [
  {
    role: 'supervisor',
    title: 'Site Supervisor',
    body: 'Photograph a bill at the site and send it to the office, even with no signal.',
    icon: IconTruck,
  },
  {
    role: 'accountant',
    title: 'Office / Accountant',
    body: 'Check each bill against its purchase order, match or flag it, and track payments.',
    icon: IconClipboardCheck,
  },
]

const back = () => (router.canGoBack() ? router.back() : router.replace('/login'))

export default function Demo() {
  const insets = useSafeAreaInsets()
  const { login } = useSession()
  const [busy, setBusy] = useState<Role | null>(null)
  const [error, setError] = useState<string | null>(null)
  // A login that takes this long is the free-plan server waking up, not a fault: say so.
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!busy) return
    const timer = setTimeout(() => setSlow(true), 5000)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [busy])

  async function tryRole(role: Role) {
    setError(null)
    setBusy(role)
    try {
      const creds = DEMO_CREDENTIALS[role]
      const user = await login(creds.phone, creds.password)
      router.replace(`/${user.role}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={[styles.page, { paddingBottom: 32 + insets.bottom }]}>
        <Tap onPress={back} accessibilityLabel="Back to log in" style={[glassStrong, styles.back]}>
          <IconBack size={20} stroke={colors.ink} />
        </Tap>

        <View style={styles.body}>
          <T size={28} weight={700} lh={1.25}>
            Try the demo
          </T>
          <T size={14} lh={1.625} color={colors.inkMuted} style={{ marginTop: 6, marginBottom: 24 }}>
            Pick a role to look around. The demo is shared with everyone trying it, so please don’t send real bills.
          </T>

          <View style={{ gap: 12 }}>
            {ROLES.map(({ role, title, body, icon: RoleIcon }, index) => (
              <ItemIn key={role} index={index}>
                <Tap
                  press="scale"
                  onPress={() => void tryRole(role)}
                  disabled={busy !== null}
                  accessibilityLabel={`Try the demo as ${title}`}
                  style={[glass, styles.role, busy !== null && { opacity: 0.6 }]}
                >
                  <View style={styles.roleIcon}>
                    <RoleIcon size={22} stroke={colors.white} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={15.5} weight={700}>
                      {busy === role ? 'Opening…' : title}
                    </T>
                    <T size={12.5} lh={1.4} color={colors.inkMuted} style={{ marginTop: 2 }}>
                      {body}
                    </T>
                  </View>
                  <IconChevronRight size={18} stroke={colors.inkFaint} />
                </Tap>
              </ItemIn>
            ))}
          </View>

          {error ? (
            <Notice tone="warning" style={{ marginTop: 16 }}>
              {error}
            </Notice>
          ) : null}
          {slow ? (
            <T size={12.5} lh={1.4} color={colors.inkMuted} style={{ textAlign: 'center', marginTop: 16 }}>
              The server is waking up. The first login of the day can take up to a minute.
            </T>
          ) : null}
        </View>

        <Tap onPress={back} style={{ alignSelf: 'center' }} hitSlop={8}>
          <T size={12} color={colors.inkFaint}>
            {'Have an account? '}
            <T size={12} weight={600} color={colors.accentInk}>
              Log in
            </T>
          </T>
        </Tap>
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 24 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  body: { flexGrow: 1, justifyContent: 'center', paddingVertical: 32 },
  role: { borderRadius: 22, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 16 },
  roleIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    experimental_backgroundImage: navyGradient,
    boxShadow: shadowSoft,
  },
})
