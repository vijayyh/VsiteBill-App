import { Image } from 'expo-image'
import { router } from 'expo-router'
import * as SecureStore from 'expo-secure-store'
import { useEffect, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Screen } from '../components/Screen'
import { T } from '../components/T'
import { IconClipboardCheck, IconTruck } from '../components/icons'
import { Notice, PrimaryButton, Tap } from '../components/ui'
import { DEMO_CREDENTIALS, useSession } from '../lib/session'
import { accentShade, alpha, colors, fonts, glass, glassStrong } from '../lib/theme'

// The last phone number typed on this phone, so next time only the password is needed (web:
// LAST_PHONE_KEY in Login.tsx). Never the password itself.
const LAST_PHONE_KEY = 'siteverify.lastPhone'

function LoginField({
  label,
  reveal,
  ...input
}: { label: string; reveal?: boolean } & React.ComponentProps<typeof TextInput>) {
  const [focused, setFocused] = useState(false)
  const [shown, setShown] = useState(false)
  return (
    <View>
      <T size={12.5} weight={600} color={colors.label} style={{ marginBottom: 6, marginLeft: 16 }}>
        {label}
      </T>
      {/* Outline on a wrapper: changing it on the TextInput itself makes Android drop its padding. */}
      <View style={[styles.fieldFrame, focused && styles.fieldFocused]}>
        <TextInput
          {...input}
          secureTextEntry={reveal ? !shown : input.secureTextEntry}
          underlineColorAndroid="transparent"
          placeholderTextColor={colors.inkFaint}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.field, reveal && { paddingRight: 72 }]}
        />
        {reveal ? (
          <Tap
            onPress={() => setShown((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ selected: shown }}
            accessibilityLabel={shown ? 'Hide password' : 'Show password'}
            hitSlop={8}
            style={styles.reveal}
          >
            <T size={12} weight={600} color={colors.inkMuted}>
              {shown ? 'Hide' : 'Show'}
            </T>
          </Tap>
        ) : null}
      </View>
    </View>
  )
}

export default function Login() {
  const { login, expired } = useSession()
  const insets = useSafeAreaInsets()
  const [phone, setPhone] = useState('+91 ')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // A login that takes this long is the free-plan server waking up, not a fault: say so.
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    SecureStore.getItemAsync(LAST_PHONE_KEY)
      .then((saved) => {
        if (saved) setPhone((typed) => (typed.trim() === '+91' ? saved : typed))
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!busy) return
    const timer = setTimeout(() => setSlow(true), 5000)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [busy])

  async function attemptLogin(phoneValue: string, passwordValue: string, remember = true) {
    setError(null)
    setBusy(true)
    try {
      const user = await login(phoneValue, passwordValue)
      if (remember) await SecureStore.setItemAsync(LAST_PHONE_KEY, phoneValue.trim()).catch(() => {})
      router.replace(`/${user.role}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  function handleDemo(role: 'supervisor' | 'accountant') {
    const creds = DEMO_CREDENTIALS[role]
    setPhone(creds.phone)
    void attemptLogin(creds.phone, creds.password, false)
  }

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.page, { paddingBottom: 32 + insets.bottom }]} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <View style={styles.logo}>
              <Image source={require('../../assets/splash-icon.png')} style={{ width: 44, height: 44 }} />
            </View>
            <View>
              <T size={17} weight={700} lh={1.25}>
                SiteVerify
              </T>
              <T size={12} lh={16 / 12} color={colors.inkMuted} style={{ marginTop: 2 }}>
                KH & Sustaniq sites
              </T>
            </View>
          </View>

          <T size={30} weight={700} lh={1.2} style={{ letterSpacing: -0.6 }} accessibilityRole="header">
            Welcome back
          </T>
          <T size={14} color={colors.inkMuted} style={{ marginTop: 6, marginBottom: 28 }}>
            Log in with the phone number your admin registered.
          </T>
          {expired && !error ? (
            <Notice tone="warning" style={{ marginTop: -12, marginBottom: 20 }}>
              You’ve been logged out (your login expired or your password was changed). Please log in again. Bills waiting for signal are kept and send after you log in.
            </Notice>
          ) : null}

          <View style={[glass, styles.form]}>
            <View>
              <LoginField label="Phone number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
              <T size={11} color={colors.inkFaint} style={{ marginTop: 6, marginLeft: 16 }}>
                With or without +91 and spaces.
              </T>
            </View>
            <LoginField
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              reveal
              placeholder="········"
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={() => void attemptLogin(phone, password)}
            />

            {error ? (
              <Notice tone="danger" style={{ marginTop: -4 }}>
                {error}
              </Notice>
            ) : null}

            <Tap onPress={() => router.push('/forgot-password')} style={{ alignSelf: 'flex-end', marginTop: -8, marginRight: 8 }} hitSlop={8}>
              <T size={12.5} weight={600} color={colors.accentInk}>
                Forgot password?
              </T>
            </Tap>

            <PrimaryButton onPress={() => void attemptLogin(phone, password)} disabled={busy} style={styles.submit}>
              <T size={15} weight={700} color={colors.white}>
                {busy ? 'Logging in…' : 'Log in'}
              </T>
            </PrimaryButton>
            {slow ? (
              <T size={12.5} lh={1.375} color={colors.inkMuted} style={{ textAlign: 'center', marginTop: -4 }} accessibilityRole="text">
                The server is waking up. The first login of the day can take up to a minute.
              </T>
            ) : null}
          </View>

          <View style={styles.divider}>
            <View style={styles.rule} />
            <T size={11} weight={600} color={colors.inkFaint} style={{ letterSpacing: 0.4 }}>
              OR TRY A DEMO ROLE
            </T>
            <View style={styles.rule} />
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Tap press="scale" onPress={() => handleDemo('supervisor')} disabled={busy} style={[glass, styles.demo, busy && { opacity: 0.6 }]}>
              <IconTruck size={15} stroke={colors.accentInk} />
              <T size={12.5} weight={600}>
                Site Supervisor
              </T>
            </Tap>
            <Tap press="scale" onPress={() => handleDemo('accountant')} disabled={busy} style={[glass, styles.demo, busy && { opacity: 0.6 }]}>
              <IconClipboardCheck size={15} stroke={colors.accentInk} />
              <T size={12.5} weight={600}>
                Office / Accountant
              </T>
            </Tap>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 32 },
  form: { gap: 16, marginBottom: 22, borderRadius: 24, padding: 16, paddingTop: 20 },
  reveal: { position: 'absolute', right: 8, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 12 },
  logo: { width: 44, height: 44, borderRadius: 10, boxShadow: `0px 6px 10px ${accentShade(0.28)}` },
  field: {
    backgroundColor: 'transparent',
    paddingHorizontal: 20,
    paddingVertical: 14,
    fontFamily: fonts[400],
    fontSize: 14.5,
    color: colors.ink,
  },
  fieldFrame: { ...glassStrong, borderRadius: 999 },
  fieldFocused: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: alpha(colors.accentInk, 0.5) },
  submit: { marginTop: 4, paddingVertical: 16 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 18 },
  rule: { flex: 1, height: 1, backgroundColor: colors.borderStrong },
  demo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 999,
  },
})
