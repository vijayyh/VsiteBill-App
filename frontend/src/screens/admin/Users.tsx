import { useState } from 'react'
import { AdminShell } from '../../components/AdminShell'
import { SearchField } from '../../components/ui'
import { api, ApiError, useApiGet } from '../../lib/api'
import { NewPasswordForm } from './NewPasswordForm'
import type { AdminUser, Project } from '../../lib/types'
import { useSession, type Role } from '../../lib/session'

const roleLabel: Record<Role, string> = {
  supervisor: 'Supervisor',
  accountant: 'Accountant',
  admin: 'Admin',
}

/** Ticks for picking projects: a rounded chip per project, ticked ones filled. */
function ProjectChecks({ projects, value, onChange }: { projects: Project[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Projects">
      {projects.map((p) => {
        const on = value.includes(p.id)
        return (
          <button
            key={p.id}
            type="button"
            role="checkbox"
            aria-checked={on}
            onClick={() => onChange(on ? value.filter((id) => id !== p.id) : [...value, p.id])}
            className={`text-left rounded-[12px] px-3 py-2 text-[12px] font-semibold transition-colors ring-1 ${
              on ? 'bg-accent text-white ring-accent' : 'bg-card/70 text-ink ring-line/[0.08]'
            }`}
          >
            <span className="block text-[12px] font-semibold opacity-80">{p.code}</span>
            {p.name}
          </button>
        )
      })}
    </div>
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
      <div className="mt-2.5 flex items-start justify-between gap-2">
        <div className="text-[13px] min-w-0">
          <span className="text-ink-muted">Projects: </span>
          {assigned.length ? (
            <span className="font-semibold">{assigned.map((p) => p.code).join(', ')}</span>
          ) : (
            <span className="font-semibold text-warning-text">none yet, so they can't send bills</span>
          )}
        </div>
        <button
          onClick={() => {
            setPicked(user.projectIds ?? [])
            setEditing(true)
          }}
          className="flex-shrink-0 text-[13px] font-semibold text-accent-ink bg-info-bg rounded-full px-3 py-1.5"
        >
          Edit
        </button>
      </div>
    )
  }
  return (
    <div className="mt-2.5 flex flex-col gap-2">
      <div className="text-[12.5px] text-ink-muted">Which projects does {user.name} work on? They see and send bills to these only.</div>
      <ProjectChecks projects={projects} value={picked} onChange={setPicked} />
      {error && <div className="text-[13px] font-semibold text-warning-text">{error}</div>}
      <div className="flex gap-2">
        <button onClick={() => setEditing(false)} className="flex-grow py-2 rounded-full glass text-ink text-[13.5px] font-semibold">
          Cancel
        </button>
        <button
          onClick={() => void save()}
          disabled={busy}
          className="flex-grow py-2 rounded-full bg-accent text-white text-[13.5px] font-semibold disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  )
}

/** The current password of a supervisor or accountant, hidden until the admin taps Show. */
function PasswordView({ user }: { user: AdminUser }) {
  const [state, setState] = useState<'hidden' | 'busy' | 'shown'>('hidden')
  const [password, setPassword] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function show() {
    setState('busy')
    setError(null)
    try {
      const res = await api.get<{ password: string | null }>(`/api/admin/users/${user.id}/password`)
      setPassword(res.password)
      setState('shown')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the password')
      setState('hidden')
    }
  }

  return (
    <div className="mt-2 flex items-center gap-2 text-[13px] min-w-0">
      <span className="text-ink-muted flex-shrink-0">Password:</span>
      {state === 'shown' ? (
        password ? (
          <span className="font-semibold tracking-wide select-all truncate">{password}</span>
        ) : (
          <span className="text-ink-faint">not known yet (shows after their next login, or set one below)</span>
        )
      ) : (
        <span className="text-ink-faint tracking-[0.2em]">••••••••</span>
      )}
      <button
        onClick={() => (state === 'shown' ? setState('hidden') : void show())}
        disabled={state === 'busy'}
        className="ml-auto flex-shrink-0 text-[13px] font-semibold text-accent-ink px-2 py-0.5 disabled:opacity-60"
      >
        {state === 'shown' ? 'Hide' : state === 'busy' ? '…' : 'Show'}
      </button>
      {error && <span className="text-warning-text font-semibold">{error}</span>}
    </div>
  )
}

/** "Remove": the user is logged out and can't log in; their bills and history stay. Undo with Restore. */
function RemoveUser({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const [step, setStep] = useState<'idle' | 'confirm' | 'busy'>('idle')
  const [error, setError] = useState<string | null>(null)

  async function remove() {
    setStep('busy')
    setError(null)
    try {
      await api.delete(`/api/admin/users/${user.id}`)
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove this user')
      setStep('confirm')
    }
  }

  if (step === 'idle') {
    return (
      <div className="mt-2">
        <button onClick={() => setStep('confirm')} className="text-[13px] font-semibold text-danger bg-danger-bg rounded-full px-3 py-1.5">
          Remove user
        </button>
      </div>
    )
  }
  return (
    <div className="mt-2.5 rounded-[12px] bg-danger-bg/70 ring-1 ring-danger/20 px-3 py-2.5 flex flex-col gap-2">
      <div className="text-[13px] text-ink leading-snug">
        Remove <b>{user.name}</b>? They're logged out on every phone and can't log in. Their bills stay, and you can
        restore them later{user.isDemo ? '. This is a demo account: the matching "Try the demo" button stops working.' : '.'}
      </div>
      {error && <div className="text-[13px] font-semibold text-warning-text">{error}</div>}
      <div className="flex gap-2">
        <button onClick={() => setStep('idle')} className="flex-grow py-2 rounded-full glass text-ink text-[13.5px] font-semibold">
          Cancel
        </button>
        <button
          onClick={() => void remove()}
          disabled={step === 'busy'}
          className="flex-grow py-2 rounded-full bg-card text-danger ring-1 ring-danger/50 text-[13.5px] font-semibold disabled:opacity-60"
        >
          {step === 'busy' ? 'Removing…' : 'Remove'}
        </button>
      </div>
    </div>
  )
}

/** A removed user, with Restore. */
function RemovedCard({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function restore() {
    setBusy(true)
    setError(null)
    try {
      await api.post(`/api/admin/users/${user.id}/restore`)
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not restore this user')
      setBusy(false)
    }
  }

  return (
    <div className="glass rounded-card p-3 opacity-80">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-card ring-2 ring-edge/80 flex items-center justify-center text-[13px] font-semibold text-ink-muted flex-shrink-0">
          {user.initials}
        </div>
        <div className="flex-grow min-w-0">
          <div className="text-[14.5px] font-semibold truncate">{user.name}</div>
          <div className="text-[13px] text-ink-muted mt-px">
            {user.phone} · {roleLabel[user.role]}
          </div>
          <div className="text-[12px] text-ink-faint mt-px">
            Removed {user.removedAt ? new Date(user.removedAt).toLocaleDateString() : ''}
          </div>
        </div>
        <button
          onClick={() => void restore()}
          disabled={busy}
          className="text-[13px] font-semibold text-accent-ink bg-info-bg rounded-full px-3 py-1.5 disabled:opacity-60"
        >
          {busy ? 'Restoring…' : 'Restore'}
        </button>
      </div>
      {error && <div className="text-[13px] font-semibold text-warning-text mt-2">{error}</div>}
    </div>
  )
}

/** "Reset password": the admin types the new password (or lets one be made up), then sees it to relay. */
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
      <div className="mt-2.5 bg-success-bg/90 ring-1 ring-success-border rounded-[12px] px-3 py-2">
        <div className="text-[12px] text-success-text font-semibold">New password — send this to {user.name} on WhatsApp (their old password is now logged out):</div>
        <div className="flex items-center justify-between gap-2 mt-0.5">
          <span className="text-[16px] font-semibold text-success-text tracking-wide select-all">{password}</span>
          <button onClick={() => setStep('idle')} className="text-[13px] font-semibold text-success-text bg-card/70 rounded-full px-3 py-1">
            Done
          </button>
        </div>
      </div>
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
    <div className="mt-2.5 flex items-center gap-2">
      <button onClick={() => setStep('confirm')} className="text-[13px] font-semibold text-accent-ink bg-info-bg rounded-full px-3 py-1.5">
        Reset password
      </button>
    </div>
  )
}

export function AdminUsers() {
  const { user: me } = useSession()
  const { data, refetch } = useApiGet<{ users: AdminUser[] }>('/api/admin/users')
  const projects = useApiGet<{ projects: Project[] }>('/api/projects').data?.projects ?? []
  const [newProjects, setNewProjects] = useState<string[]>([])
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('+91 ')
  const [role, setRole] = useState<Role>('supervisor')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<{ name: string; phone: string; password: string } | null>(null)

  const users = data?.users ?? []
  // Search by name, or by phone number however it's typed (spaces, +91 or not).
  const [query, setQuery] = useState('')
  const words = query.trim().toLowerCase()
  const digits = words.replace(/\D/g, '')
  const matches = (u: AdminUser) =>
    !words || u.name.toLowerCase().includes(words) || (digits.length >= 3 && u.phone.replace(/\D/g, '').includes(digits))
  const shown = users.filter(matches)
  const team = shown.filter((u) => !u.isDemo && !u.removedAt)
  const demo = shown.filter((u) => u.isDemo && !u.removedAt)
  const removed = shown.filter((u) => u.removedAt)
  const [showRemoved, setShowRemoved] = useState(false)


  const card = (u: AdminUser) => (
    <div key={u.id} className="glass rounded-card p-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-accent-2 to-accent ring-2 ring-edge/80 flex items-center justify-center text-[13px] font-semibold text-white flex-shrink-0">
                {u.initials}
              </div>
              <div className="flex-grow min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[14.5px] font-semibold truncate">{u.name}</span>
                  {u.isDemo && (
                    <span className="text-[11px] font-semibold uppercase tracking-wide rounded-full px-2 py-0.5 bg-warning-bg text-warning-text flex-shrink-0">
                      Demo
                    </span>
                  )}
                </div>
                {u.demoNote && <div className="text-[12px] text-ink-faint mt-px">{u.demoNote}</div>}
                <div className="text-[13px] text-ink-muted mt-px">{u.phone}</div>
                {u.role !== 'admin' && (
                  <div className="text-[12px] text-ink-faint mt-px">
                    {u.deliveryCount} bill{u.deliveryCount === 1 ? '' : 's'} across {u.projectsUploadedTo}{' '}
                    project{u.projectsUploadedTo === 1 ? '' : 's'}
                  </div>
                )}
              </div>
              <div className="text-[12px] font-semibold rounded-full px-2.5 py-1 bg-card/75 ring-1 ring-card text-ink-muted whitespace-nowrap">
                {roleLabel[u.role]}
              </div>
            </div>
            {u.role === 'supervisor' && <SupervisorProjects user={u} projects={projects} onSaved={refetch} />}
            {/* Your own password is changed from Profile, which asks for the current one. */}
            {u.role !== 'admin' && <PasswordView user={u} />}
            {u.id !== me?.id && <ResetPassword user={u} />}
            {u.id !== me?.id && <RemoveUser user={u} onDone={refetch} />}
          </div>
  )

  async function submit(e: React.FormEvent) {
    e.preventDefault()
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
    <AdminShell title="Users">
      {created && (
        <div className="bg-success-bg/90 ring-1 ring-success-border rounded-card p-3.5 mb-4">
          <div className="text-[14px] font-semibold text-success-text">{created.name} was created</div>
          <div className="text-[13px] text-success-text mt-1">
            Phone: {created.phone}
            <br />
            Temporary password: <span className="font-semibold tracking-wide">{created.password}</span>
          </div>
          <div className="text-[12px] text-success-text mt-1.5">
            Relay these to them directly — this won't be shown again.
          </div>
        </div>
      )}

      {!showForm && (
        <button
          onClick={() => setShowForm(true)}
          className="w-full desk:w-auto desk:self-start desk:px-8 py-3 rounded-full glass text-ink text-[15px] font-semibold mb-4"
        >
          + Add user
        </button>
      )}

      {showForm && (
        <form onSubmit={submit} className="glass rounded-card p-4 mb-4 flex flex-col gap-3 desk:max-w-[560px]">
          <div>
            <label className="text-[12.5px] font-semibold text-label mb-1 block" htmlFor="new-name">
              Name
            </label>
            <input
              id="new-name"
              required
              className="w-full rounded-[14px] glass-strong px-3.5 py-2.5 text-[14.5px] outline-solid outline-0 outline-transparent focus:outline-2 focus:outline-accent/40"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[12.5px] font-semibold text-label mb-1 block" htmlFor="new-phone">
              Phone number
            </label>
            <input
              id="new-phone"
              required
              className="w-full rounded-[14px] glass-strong px-3.5 py-2.5 text-[14.5px] outline-solid outline-0 outline-transparent focus:outline-2 focus:outline-accent/40"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[12.5px] font-semibold text-label mb-1 block" htmlFor="new-role">
              Role
            </label>
            <select
              id="new-role"
              className="w-full rounded-[14px] glass-strong px-3.5 py-2.5 text-[14.5px] outline-solid outline-0 outline-transparent focus:outline-2 focus:outline-accent/40"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              <option value="supervisor">Supervisor</option>
              <option value="accountant">Accountant</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          {role === 'supervisor' && projects.length > 0 && (
            <div>
              <div className="text-[12.5px] font-semibold text-label mb-1">Projects</div>
              <ProjectChecks projects={projects} value={newProjects} onChange={setNewProjects} />
              <div className="text-[12px] text-ink-faint mt-1">They see and send bills to these only. You can change this later.</div>
            </div>
          )}

          {error && <div className="text-[13px] font-semibold text-warning-text">{error}</div>}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="flex-grow py-2.5 rounded-full glass text-ink text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-grow py-2.5 rounded-full bg-accent text-white text-[14px] font-semibold shadow-soft disabled:opacity-60"
            >
              {busy ? 'Creating…' : 'Create'}
            </button>
          </div>
        </form>
      )}

      <div className="mb-3">
        <SearchField value={query} onChange={setQuery} placeholder="Search by name or phone number" />
      </div>

      {!data && <div className="text-[15px] text-ink-muted">Loading users…</div>}
      {data && query && team.length + demo.length === 0 && (
        <div className="text-[15px] text-ink-muted">No one matches “{query}”.</div>
      )}

      {team.length > 0 && (
        <>
          <div className="text-[18px] font-semibold text-ink-muted leading-[1.25] mb-2.5">Your team · {team.length}</div>
          <div className="stagger flex flex-col gap-2.5 mb-5 desk:grid desk:grid-cols-2 desk:items-start">{team.map(card)}</div>
        </>
      )}

      {demo.length > 0 && (
        <>
          <div className="text-[18px] font-semibold text-ink-muted leading-[1.25]">Demo accounts · {demo.length}</div>
          <div className="text-[12.5px] text-ink-faint mt-1 mb-2.5 leading-snug">
            Made at setup, not real people. The two demo logins are shared by everyone who taps “Try the demo”.
          </div>
          <div className="stagger flex flex-col gap-2.5 desk:grid desk:grid-cols-2 desk:items-start">{demo.map(card)}</div>
        </>
      )}

      {removed.length > 0 && (
        <div className="mt-5">
          <button
            onClick={() => setShowRemoved((v) => !v)}
            className="text-[18px] font-semibold text-ink-muted leading-[1.25] mb-2.5"
            aria-expanded={showRemoved || !!query}
          >
            Removed · {removed.length} {showRemoved || query ? '▾' : '▸'}
          </button>
          {(showRemoved || query) && (
            <div className="stagger flex flex-col gap-2.5 desk:grid desk:grid-cols-2 desk:items-start">
              {removed.map((u) => (
                <RemovedCard key={u.id} user={u} onDone={refetch} />
              ))}
            </div>
          )}
        </div>
      )}
    </AdminShell>
  )
}
