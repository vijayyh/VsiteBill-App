import { useState } from 'react'
import { View } from 'react-native'
import { colors } from '../lib/theme'
import { AdminField } from './AdminShell'
import { T } from './T'
import { PrimaryButton, SecondaryButton } from './ui'

/**
 * The admin sets someone's new password: types one, or leaves the box empty and the server makes
 * one up. Used for a password request (Overview) and for Reset password (Users).
 * Web: screens/admin/NewPasswordForm.tsx.
 */
export function NewPasswordForm({
  name,
  busy,
  error,
  onCancel,
  onSubmit,
}: {
  name: string
  busy: boolean
  error: string | null
  onCancel: () => void
  onSubmit: (password: string) => void
}) {
  const [password, setPassword] = useState('')
  const typed = password.trim()
  const tooShort = typed.length > 0 && typed.length < 8
  const submit = () => {
    if (!tooShort) onSubmit(typed)
  }

  return (
    <View style={{ marginTop: 10, gap: 8 }}>
      <AdminField
        label={`New password for ${name}`}
        value={password}
        onChangeText={setPassword}
        placeholder="Type one, or leave empty to make one up"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <T size={11} lh={1.4} weight={tooShort ? 600 : 400} color={tooShort ? colors.warningText : colors.inkFaint} style={{ marginLeft: 4 }}>
        At least 8 characters. Their old password stops working on every phone.
      </T>
      {error ? (
        <T size={12} weight={600} color={colors.warningText} style={{ marginLeft: 4 }}>
          {error}
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <SecondaryButton onPress={onCancel} style={{ flexGrow: 1, paddingVertical: 8 }}>
          <T size={12.5} weight={600}>
            Cancel
          </T>
        </SecondaryButton>
        <PrimaryButton onPress={submit} disabled={busy || tooShort} style={{ flexGrow: 1, paddingVertical: 8 }}>
          <T size={12.5} weight={700} color={colors.white}>
            {busy ? 'Setting…' : typed ? 'Set this password' : 'Make one up'}
          </T>
        </PrimaryButton>
      </View>
    </View>
  )
}
