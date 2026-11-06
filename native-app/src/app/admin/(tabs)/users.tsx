import { useRef, useState } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'
import { AdminField, AdminShell } from '../../../components/AdminShell'
import { NewPasswordForm } from '../../../components/NewPasswordForm'
import { SelectField } from '../../../components/SelectField'
import { T } from '../../../components/T'
import { PrimaryButton, SearchField, SecondaryButton, Tap } from '../../../components/ui'
import { api, ApiError, useApiGet } from '../../../lib/api'
import { useSession, type Role } from '../../../lib/session'
import { alpha, colors, edge, glass, navyGradient, radii, ring, shadowSoft, surface } from '../../../lib/theme'
import type { AdminUser, Project } from '../../../lib/types'

// Same as the web app's admin Users tab (frontend/src/screens/admin/Users.tsx).
const roleLabel: Record<Role, string> = {
  supervisor: 'Supervisor',
  accountant: 'Accountant',
  admin: 'Admin',
}

/** Ticks for picking projects: a rounded chip per project, ticked ones filled (web: ProjectChecks). */
function ProjectChecks({ projects, value, onChange }: { projects: Project[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {projects.map((p) => {
        const on = value.includes(p.id)
        return (
          <Tap
            key={p.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(on ? value.filter((id) => id !== p.id) : [...value, p.id])}
            style={[styles.projectChip, on ? { backgroundColor: colors.accent, ...ring(1, colors.accent) } : null]}
          >
            <T size={10.5} weight={700} color={on ? colors.white : colors.inkMuted}>
              {p.code}
            </T>
            <T size={12} weight={600} color={on ? colors.white : colors.ink}>
              {p.name}
            </T>
          </Tap>
        )
      })}
    </View>
  )
}

/** A supervisor's projects (they see and send bills to these only), with Edit for the admin. */
function SupervisorProjects({ user, projects, onSaved }: { user: AdminUser; projects: Project[]; onSaved: () => void }) {
  const [editing, setEditing] = useState(false)
  const [picked, setPicked] = useState<string[]>(user.projectIds ?? [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const assigned = projects.filter((p) => user.projectIds?.includes(p.id))

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await api.put(`/api/admin/users/${user.id}/projects`, { projectIds: picked })
      setEditing(false)
      onSaved()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the projects')
    } finally {
      setBusy(false)
    }
  }

  if (!editing) {
    return (
      <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <T size={12} color={colors.inkMuted} style={{ flex: 1 }}>
          {'Projects: '}
          {assigned.length ? (
            <T size={12} weight={600} color={colors.ink}>
              {assigned.map((p) => p.code).join(', ')}
            </T>
          ) : (
            <T size={12} weight={600} color={colors.warningText}>
              {"none yet, so they can't send bills"}
            </T>
          )}
        </T>
        <Tap
          onPress={() => {
            setPicked(user.projectIds ?? [])
            setEditing(true)
          }}
          style={[styles.chip, { backgroundColor: colors.infoBg }]}
        >
          <T size={12} weight={700} color={colors.accentInk}>
            Edit
          </T>
        </Tap>
      </View>
    )
  }
  return (
    <View style={{ marginTop: 10, gap: 8 }}>
      <T size={11.5} color={colors.inkMuted}>
        Which projects does {user.name} work on? They see and send bills to these only.
      </T>
      <ProjectChecks projects={projects} value={picked} onChange={setPicked} />
      {error ? (
        <T size={12} weight={600} color={colors.warningText}>
          {error}
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <SecondaryButton onPress={() => setEditing(false)} style={{ flexGrow: 1, paddingVertical: 8 }}>
          <T size={12.5} weight={600}>
            Cancel
          </T>
        </SecondaryButton>
        <PrimaryButton onPress={() => void save()} disabled={busy} style={{ flexGrow: 1, paddingVertical: 8 }}>
          <T size={12.5} weight={700} color={colors.white}>
            {busy ? 'Saving…' : 'Save'}
          </T>
        </PrimaryButton>
      </View>
    </View>
  )
}

/** "Reset password" with a confirm tap, then the new temporary password to relay. */
function ResetPassword({ user }: { user: AdminUser }) {
  const [step, setStep] = useState<'idle' | 'confirm' | 'busy' | 'done'>('idle')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function reset(chosen: string) {
    setStep('busy')
    setError(null)
    try {
      const res = await api.post<{ temporaryPassword: string }>(`/api/admin/users/${user.id}/reset-password`, {
        password: chosen,
      })
      setPassword(res.temporaryPassword)
      setStep('done')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reset the password')
      setStep('confirm')
    }
  }

  if (step === 'done') {
    return (
      <View style={styles.newPassword}>
        <T size={11} weight={600} color={colors.successText}>
          New password — send this to {user.name} on WhatsApp (their old password is now logged out):
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
          <T size={15} weight={700} color={colors.successText} selectable style={{ letterSpacing: 0.375 }}>
            {password}
          </T>
          <Tap onPress={() => setStep('idle')} style={styles.done}>
            <T size={12} weight={700} color={colors.successText}>
              Done
            </T>
          </Tap>
        </View>
      </View>
    )
  }

  if (step !== 'idle') {
    return (
      <NewPasswordForm
        name={user.name}
        busy={step === 'busy'}
        error={error}
        onCancel={() => {
          setStep('idle')
          setError(null)
        }}
        onSubmit={(chosen) => void reset(chosen)}
      />
    )
  }

  return (
    <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <Tap onPress={() => setStep('confirm')} style={[styles.chip, { backgroundColor: colors.infoBg }]}>
        <T size={12} weight={700} color={colors.accentInk}>
          Reset password
        </T>
      </Tap>
    </View>
  )
}

export default function AdminUsers() {
  const { user: me } = useSession()
  const { data, refetch, refresh, refreshing } = useApiGet<{ users: AdminUser[] }>('/api/admin/users')
  const projects = useApiGet<{ projects: Project[] }>('/api/projects').data?.projects ?? []
  const [newProjects, setNewProjects] = useState<string[]>([])
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('+91 ')
  const [role, setRole] = useState<Role>('supervisor')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<{ name: string; phone: string; password: string } | null>(null)
  const nameRef = useRef<TextInput>(null)
  const phoneRef = useRef<TextInput>(null)

  const users = data?.users ?? []
  // Search by name, or by phone number however it's typed (spaces, +91 or not). Web: Users.tsx.
  const [query, setQuery] = useState('')
  const words = query.trim().toLowerCase()
  const digits = words.replace(/\D/g, '')
  const matches = (u: AdminUser) =>
    !words || u.name.toLowerCase().includes(words) || (digits.length >= 3 && u.phone.replace(/\D/g, '').includes(digits))
  const shown = users.filter(matches)
  const team = shown.filter((u) => !u.isDemo)
  const demo = shown.filter((u) => u.isDemo)

  const card = (u: AdminUser) => (
    <View key={u.id} style={[glass, styles.user]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={styles.avatar}>
                <T size={12} weight={700} color={colors.white}>
                  {u.initials}
                </T>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <T size={13.5} weight={700} numberOfLines={1} style={{ flexShrink: 1 }}>
                    {u.name}
                  </T>
                  {u.isDemo ? (
                    <View style={styles.demoBadge}>
                      <T size={10} weight={700} color={colors.warningText} style={{ letterSpacing: 0.4 }}>
                        DEMO
                      </T>
                    </View>
                  ) : null}
                </View>
                {u.demoNote ? (
                  <T size={11} color={colors.inkFaint} style={{ marginTop: 1 }}>
                    {u.demoNote}
                  </T>
                ) : null}
                <T size={12} lh={16 / 12} color={colors.inkMuted} style={{ marginTop: 1 }}>
                  {u.phone}
                </T>
                {u.role !== 'admin' ? (
                  <T size={11} color={colors.inkFaint} style={{ marginTop: 1 }}>
                    {u.deliveryCount} bill{u.deliveryCount === 1 ? '' : 's'} across {u.projectsUploadedTo} project
                    {u.projectsUploadedTo === 1 ? '' : 's'}
                  </T>
                ) : null}
              </View>
              <View style={styles.role}>
                <T size={10.5} weight={700} color={colors.inkMuted}>
                  {roleLabel[u.role]}
                </T>
              </View>
            </View>
            {u.role === 'supervisor' ? <SupervisorProjects user={u} projects={projects} onSaved={refetch} /> : null}
            {/* Your own password is changed from Profile, which asks for the current one. */}
            {u.id !== me?.id ? <ResetPassword user={u} /> : null}
          </View>
  )


  async function submit() {
    // The web form's `required` fields: an empty one is focused instead of submitting.
    if (!name) return nameRef.current?.focus()
    if (!phone) return phoneRef.current?.focus()
    setBusy(true)
    setError(null)
    try {
      const res = await api.post<{ user: AdminUser; temporaryPassword: string }>('/api/admin/users', {
        name,
        phone,
        role,
        ...(role === 'supervisor' ? { projectIds: newProjects } : {}),
      })
      setCreated({ name: res.user.name, phone: res.user.phone, password: res.temporaryPassword })
      setName('')
      setPhone('+91 ')
      setRole('supervisor')
      setNewProjects([])
      setShowForm(false)
      refetch()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create that user')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AdminShell title="Users" refreshing={refreshing} onRefresh={refresh}>
      {created ? (
        <View style={styles.created}>
          <T size={13} weight={700} color={colors.successText}>
            {created.name} was created
          </T>
          <T size={12} lh={16 / 12} color={colors.successText} style={{ marginTop: 4 }}>
            Phone: {created.phone}
          </T>
          <T size={12} lh={16 / 12} color={colors.successText}>
            Temporary password:{' '}
            <T size={12} lh={16 / 12} weight={700} color={colors.successText} selectable style={{ letterSpacing: 0.3 }}>
              {created.password}
            </T>
          </T>
          <T size={11} color={colors.successText} style={{ marginTop: 6 }}>
            {"Relay these to them directly — this won't be shown again."}
          </T>
        </View>
      ) : null}

      {!showForm ? (
        <SecondaryButton onPress={() => setShowForm(true)} style={{ paddingVertical: 12, marginBottom: 16 }}>
          <T size={14} lh={20 / 14} weight={600}>
            + Add user
          </T>
        </SecondaryButton>
      ) : (
        <View style={[glass, styles.form]}>
          <AdminField ref={nameRef} label="Name" value={name} onChangeText={setName} />
          <AdminField ref={phoneRef} label="Phone number" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <SelectField
            label="Role"
            value={role}
            onChange={setRole}
            options={(['supervisor', 'accountant', 'admin'] as const).map((r) => ({ value: r, label: roleLabel[r] }))}
          />
          {role === 'supervisor' && projects.length > 0 ? (
            <View style={{ gap: 6 }}>
              <T size={11.5} weight={600} color={colors.label}>
                Projects
              </T>
              <ProjectChecks projects={projects} value={newProjects} onChange={setNewProjects} />
              <T size={11} color={colors.inkFaint}>
                They see and send bills to these only. You can change this later.
              </T>
            </View>
          ) : null}
          {error ? (
            <T size={12} weight={600} color={colors.warningText}>
              {error}
            </T>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <SecondaryButton onPress={() => setShowForm(false)} style={{ flexGrow: 1, paddingVertical: 10 }}>
              <T size={13} weight={600}>
                Cancel
              </T>
            </SecondaryButton>
            <PrimaryButton onPress={() => void submit()} disabled={busy} style={{ flexGrow: 1, paddingVertical: 10, boxShadow: shadowSoft }}>
              <T size={13} weight={700} color={colors.white}>
                {busy ? 'Creating…' : 'Create'}
              </T>
            </PrimaryButton>
          </View>
        </View>
      )}

      <View style={{ marginBottom: 12 }}>
        <SearchField value={query} onChange={setQuery} placeholder="Search by name or phone number" />
      </View>

      {query && team.length + demo.length === 0 ? (
        <T size={14} color={colors.inkMuted}>
          No one matches “{query}”.
        </T>
      ) : null}

      {team.length > 0 ? (
        <View style={{ marginBottom: 20 }}>
          <T size={12} weight={700} color={colors.inkMuted} style={styles.section}>
            {`Your team · ${team.length}`}
          </T>
          <View style={{ gap: 10 }}>{team.map(card)}</View>
        </View>
      ) : null}

      {demo.length > 0 ? (
        <View>
          <T size={12} weight={700} color={colors.inkMuted} style={[styles.section, { marginBottom: 4 }]}>
            {`Demo accounts · ${demo.length}`}
          </T>
          <T size={11.5} lh={1.4} color={colors.inkFaint} style={{ marginBottom: 10 }}>
            Made at setup, not real people. The two demo logins are shared by everyone who taps “Try the demo”.
          </T>
          <View style={{ gap: 10 }}>{demo.map(card)}</View>
        </View>
      ) : null}
    </AdminShell>
  )
}

const styles = StyleSheet.create({
  section: { textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 10 },
  demoBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: colors.warningBg, flexShrink: 0 },
  created: {
    backgroundColor: alpha(colors.successBg, 0.9),
    ...ring(1, colors.successBorder),
    borderRadius: radii.card,
    padding: 14,
    marginBottom: 16,
  },
  form: { borderRadius: radii.card, padding: 16, marginBottom: 16, gap: 12 },
  user: { borderRadius: radii.card, padding: 12 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    experimental_backgroundImage: navyGradient,
    ...ring(2, edge(0.8)),
  },
  role: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: surface(0.75),
    ...ring(1, edge(1)),
  },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  projectChip: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: surface(0.7), ...ring(1, edge(1)) },
  newPassword: {
    marginTop: 10,
    backgroundColor: alpha(colors.successBg, 0.9),
    ...ring(1, colors.successBorder),
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  done: { backgroundColor: surface(0.7), borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
})
