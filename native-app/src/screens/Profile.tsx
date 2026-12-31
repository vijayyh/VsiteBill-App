import Constants from 'expo-constants'
import { router, usePathname } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useTabBarSpace } from '../components/BottomNav'
import { IconCheck, IconChevronRight, IconClock, IconDevice, IconInfo, IconLock, IconLogOut, IconMoon, IconPalette, IconPhone, IconSun, type Icon } from '../components/icons'
import { MenuSelect } from '../components/MenuSelect'
import { Screen } from '../components/Screen'
import { updateText } from '../components/UpdateBanner'
import { T } from '../components/T'
import { Card, Field, PageTitle, PrimaryButton, Tap } from '../components/ui'
import { api, ApiError, setToken, useApiGet } from '../lib/api'
import { canUpdate, checkForUpdate, updateNow, useAppUpdate } from '../lib/appUpdate'
import { useQueuedUploads } from '../lib/offlineQueue'
import { useSession } from '../lib/session'
import { setAccent, setTheme } from '../lib/appearance'
import { ACCENTS, accentChoice, colors, edge, isDark, navyGradient, ring, shadowSoft, surface, themeChoice, type AccentChoice, type ThemeChoice } from '../lib/theme'

// Same as the web app's Profile screen (frontend/src/screens/common/Profile.tsx).
const ROLE_LABEL = { supervisor: 'Site supervisor', accountant: 'Office / accountant', admin: 'Admin' } as const

function Row({
  icon: IconC,
  label,
  value,
  onPress,
  danger = false,
  chevron = false,
  first = false,
}: {
  icon: Icon
  label: string
  value?: ReactNode
  onPress?: () => void
  danger?: boolean
  chevron?: boolean
  first?: boolean
}) {
  const content = (
    <>
      <View style={[styles.rowIcon, { backgroundColor: danger ? colors.dangerBg : surface(0.7) }]}>
        <IconC size={17} stroke={danger ? colors.danger : colors.accentInk} />
      </View>
      <T size={15} weight={600} color={danger ? colors.danger : colors.ink} style={{ flex: 1 }}>
        {label}
      </T>
      {value !== undefined ? (
        <T size={13.5} color={colors.inkMuted}>
          {value}
        </T>
      ) : null}
      {chevron ? <IconChevronRight size={16} stroke={colors.inkFaint} /> : null}
    </>
  )
  const style = [styles.row, !first && styles.rowDivider]
  return onPress ? (
    <Tap onPress={onPress} style={style}>
      {content}
    </Tap>
  ) : (
    <View style={style}>{content}</View>
  )
}

const THEMES: { value: ThemeChoice; label: string; icon: Icon }[] = [
  { value: 'light', label: 'Light', icon: IconSun },
  { value: 'dark', label: 'Dark', icon: IconMoon },
  { value: 'system', label: 'Same as phone', icon: IconDevice },
]

/** A settings row with a compact menu on the right (the web's SelectRow). */
function MenuRow({ icon: IconC, label, first = false, children }: { icon: Icon; label: string; first?: boolean; children: ReactNode }) {
  return (
    <View style={[styles.row, { paddingVertical: 10 }, !first && styles.rowDivider]}>
      <View style={[styles.rowIcon, { backgroundColor: surface(0.7) }]}>
        <IconC size={17} stroke={colors.accentInk} />
      </View>
      <T size={15} weight={600} style={{ flex: 1 }}>
        {label}
      </T>
      {children}
    </View>
  )
}

/** Light / dark and the colour theme. Picking one saves it and repaints the app. */
function Appearance() {
  const here = usePathname()
  const themeIcon = THEMES.find((t) => t.value === themeChoice)?.icon ?? IconSun
  return (
    <>
      <MenuRow first icon={themeIcon} label="Theme">
        <MenuSelect
          label="Theme"
          value={themeChoice}
          options={THEMES.map(({ value, label }) => ({ value, label }))}
          onChange={(v) => void setTheme(v as ThemeChoice, here)}
        />
      </MenuRow>
      <MenuRow icon={IconPalette} label="Colour">
        <MenuSelect
          label="Colour"
          value={accentChoice}
          options={(Object.keys(ACCENTS) as AccentChoice[]).map((value) => ({
            value,
            label: ACCENTS[value].label,
            dot: ACCENTS[value][isDark ? 'dark' : 'light'][0],
          }))}
          onChange={(v) => void setAccent(v as AccentChoice, here)}
        />
      </MenuRow>
    </>
  )
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit() {
    setError(null)
    if (next !== confirm) {
      setError('The two new passwords don’t match')
      return
    }
    setBusy(true)
    try {
      const res = await api.post<{ token: string }>('/api/auth/change-password', { currentPassword: current, newPassword: next })
      // Other logins with the old password have ended; this one carries on with the new token.
      await setToken(res.token)
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the password. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
      <Field label="Current password" secureTextEntry value={current} onChangeText={setCurrent} autoComplete="current-password" />
      <Field label="New password" secureTextEntry value={next} onChangeText={setNext} autoComplete="new-password" hint="At least 8 characters" />
      <Field label="Repeat new password" secureTextEntry value={confirm} onChangeText={setConfirm} autoComplete="new-password" />
      {error ? (
        <T size={13.5} weight={600} color={colors.warningText} style={{ marginLeft: 12 }}>
          {error}
        </T>
      ) : null}
      <PrimaryButton onPress={() => void submit()} disabled={busy || !current || !next || !confirm} style={{ paddingVertical: 12 }}>
        <T size={15} weight={600} color={colors.white}>
          {busy ? 'Saving…' : 'Save new password'}
        </T>
      </PrimaryButton>
    </View>
  )
}

/** Supervisors don't set their own password: they ask the admin, who sends a new one on WhatsApp
 * (web: RequestPassword in Profile.tsx). */
function RequestPassword({ pending, onRequested }: { pending: boolean; onRequested: () => void }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function request() {
    setBusy(true)
    setError(null)
    try {
      await api.post('/api/auth/request-password')
      setOpen(false)
      onRequested()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the request. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (pending) {
    return <Row first icon={IconCheck} label="New password requested" value="Waiting for admin" />
  }
  return (
    <>
      <Row first icon={IconLock} label="Request a new password" onPress={() => setOpen((v) => !v)} chevron={!open} />
      {open ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
          <T size={13.5} lh={1.4} color={colors.inkMuted}>
            Your admin will set a new password and send it to you on WhatsApp. Your current password keeps working until
            then.
          </T>
          {error ? (
            <T size={13.5} weight={600} color={colors.warningText} style={{ marginLeft: 12 }}>
              {error}
            </T>
          ) : null}
          <PrimaryButton onPress={() => void request()} disabled={busy} style={{ paddingVertical: 12 }}>
            <T size={15} weight={600} color={colors.white}>
              {busy ? 'Sending…' : 'Ask admin for a new password'}
            </T>
          </PrimaryButton>
        </View>
      ) : null}
    </>
  )
}

function SectionLabel({ children }: { children: string }) {
  return (
    <T size={18} weight={600} lh={1.25} color={colors.inkMuted} style={styles.sectionLabel}>
      {children}
    </T>
  )
}

/** Looks for a new version of the app, and downloads and installs it. */
function AppUpdateRow() {
  const { release, step, percent } = useAppUpdate()
  const [answer, setAnswer] = useState('')
  const [looking, setLooking] = useState(false)
  if (release) {
    return (
      <Row
        icon={IconDevice}
        label={step === 'ready' ? `Install version ${release.version}` : `Update to ${release.version}`}
        value={step === 'ready' ? undefined : step === 'failed' ? 'Continue' : updateText(step, percent, release.size)}
        onPress={step === 'downloading' ? undefined : () => void updateNow()}
        chevron={step !== 'downloading'}
      />
    )
  }
  const look = async () => {
    setLooking(true)
    const found = await checkForUpdate()
    setAnswer(found ? 'Up to date' : 'Couldn’t check')
    setLooking(false)
  }
  return <Row icon={IconDevice} label="Check for updates" value={looking ? 'Checking…' : answer || undefined} onPress={looking ? undefined : () => void look()} />
}

export default function Profile() {
  const space = useTabBarSpace()
  const { user, logout } = useSession()
  const { data, refetch } = useApiGet<{ user: { phone: string; passwordRequestPending?: boolean } }>('/api/auth/me')
  const queued = useQueuedUploads()
  const [changing, setChanging] = useState(false)
  const [changed, setChanged] = useState(false)

  if (!user) return null
  const version = Constants.expoConfig?.version ?? ''

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: space }} keyboardShouldPersistTaps="handled">
        <PageTitle title="Profile" />
        <View style={{ paddingHorizontal: 20, gap: 16 }}>
          <Card style={styles.who}>
            <View style={styles.avatar}>
              <T size={22} weight={600} color={colors.white}>
                {user.initials}
              </T>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={20} weight={600} numberOfLines={1}>
                {user.name}
              </T>
              <T size={13.5} color={colors.inkMuted}>
                {ROLE_LABEL[user.role]}
              </T>
            </View>
          </Card>

          <Card style={{ overflow: 'hidden' }}>
            <Row first icon={IconPhone} label="Phone" value={data?.user.phone ?? '…'} />
            {user.role === 'supervisor' ? <Row icon={IconClock} label="Bills waiting for signal" value={queued.length} /> : null}
          </Card>

          <View>
            <SectionLabel>Security</SectionLabel>
            <Card style={{ overflow: 'hidden' }}>
              {user.role === 'supervisor' ? (
                <RequestPassword pending={!!data?.user.passwordRequestPending} onRequested={refetch} />
              ) : (
                <>
                  <Row
                    first
                    icon={changed ? IconCheck : IconLock}
                    label={changed ? 'Password changed' : 'Change password'}
                    onPress={() => {
                      setChanging((v) => !v)
                      setChanged(false)
                    }}
                    chevron={!changing}
                  />
                  {changing ? (
                    <ChangePassword
                      onDone={() => {
                        setChanging(false)
                        setChanged(true)
                      }}
                    />
                  ) : null}
                </>
              )}
            </Card>
            <T size={12.5} lh={1.375} color={colors.inkMuted} style={{ marginTop: 8, marginLeft: 4 }}>
              {user.role === 'supervisor'
                ? 'Site supervisors’ passwords are set by the admin. A new password logs the old one out on every phone.'
                : 'Forgot it? Log out and use “Forgot password?” — an admin will set a new one for you.'}
            </T>
          </View>

          <View>
            <SectionLabel>Appearance</SectionLabel>
            <Card>
              <Appearance />
            </Card>
          </View>

          <View>
            <SectionLabel>About</SectionLabel>
            <Card style={{ overflow: 'hidden' }}>
              <Row first icon={IconInfo} label="SiteVerify" value={`Version ${version}`} />
              {canUpdate ? <AppUpdateRow /> : null}
            </Card>
          </View>

          <Card style={{ overflow: 'hidden' }}>
            <Row
              first
              icon={IconLogOut}
              label="Log out"
              danger
              onPress={() => {
                logout()
                router.replace('/login')
              }}
            />
          </Card>
        </View>
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowDivider: { borderTopWidth: 1, borderTopColor: edge(0.7) },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    ...ring(1, edge(0.8)),
  },
  who: { padding: 20, flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    experimental_backgroundImage: navyGradient,
    boxShadow: shadowSoft,
  },
  sectionLabel: { marginBottom: 8, marginLeft: 4 },
})
