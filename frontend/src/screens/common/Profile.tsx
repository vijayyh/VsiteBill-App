import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { TabScreen } from '../../components/BottomNav'
import { Card, Field, PageTitle, btnPrimary } from '../../components/ui'
import { IconCheck, IconChevronRight, IconClock, IconDevice, IconInfo, IconLock, IconLogOut, IconMonitor, IconMoon, IconPalette, IconPhone, IconSun } from '../../components/icons'
import { api, ApiError, setToken, useApiGet } from '../../lib/api'
import { useQueuedUploads } from '../../lib/offlineQueue'
import { useSession } from '../../lib/session'
import { ACCENTS, useAccent, useIsDark, useTheme, type AccentChoice, type ThemeChoice } from '../../lib/theme'
import { setLayoutChoice, useCanUseDesktop, useLayoutChoice, type LayoutChoice } from '../../lib/layout'

type Icon = ComponentType<{ size?: number; stroke?: string; strokeWidth?: number }>

const ROLE_LABEL = { supervisor: 'Site supervisor', accountant: 'Office / accountant', admin: 'Admin' } as const

function Row({ icon: Icon, label, value, onClick, danger = false, chevron = false }: {
  icon: Icon
  label: string
  value?: ReactNode
  onClick?: () => void
  danger?: boolean
  chevron?: boolean
}) {
  const content = (
    <>
      <span className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ring-1 ring-edge/80 ${danger ? 'bg-danger-bg' : 'bg-card/70'}`}>
        <Icon size={17} stroke={danger ? 'var(--color-danger)' : 'var(--color-accent-ink)'} />
      </span>
      <span className={`flex-grow text-left text-[15px] font-semibold ${danger ? 'text-danger' : ''}`}>{label}</span>
      {value && <span className="text-[13.5px] text-ink-muted">{value}</span>}
      {chevron && <IconChevronRight size={16} stroke="var(--color-ink-faint)" />}
    </>
  )
  const className = 'w-full flex items-center gap-3 px-4 py-3'
  return onClick ? (
    <button onClick={onClick} className={className}>
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  )
}

const THEMES: { value: ThemeChoice; label: string; icon: Icon }[] = [
  { value: 'light', label: 'Light', icon: IconSun },
  { value: 'dark', label: 'Dark', icon: IconMoon },
  { value: 'system', label: 'Same as phone', icon: IconDevice },
]

/** A settings row with a compact dropdown on the right: a pill that opens a small rounded menu. */
function SelectRow({ icon: Icon, label, value, onChange, options }: {
  icon: Icon
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string; dot?: string }[]
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const current = options.find((o) => o.value === value) ?? options[0]

  // Closes on a tap outside it, or Escape.
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const dot = (color?: string) =>
    color && <span className="w-3 h-3 rounded-full ring-1 ring-line/20 flex-shrink-0" style={{ background: color }} />

  return (
    <div className="w-full flex items-center gap-3 px-4 py-2.5">
      <span className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ring-1 ring-edge/80 bg-card/70">
        <Icon size={17} stroke="var(--color-accent-ink)" />
      </span>
      <span className="flex-grow text-left text-[15px] font-semibold">{label}</span>
      <span ref={box} className="relative">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${label}: ${current.label}`}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-2 rounded-full bg-card/80 ring-1 ring-line/[0.08] pl-3.5 pr-2.5 py-1.5 text-[14px] font-semibold text-ink outline-none transition-transform duration-150 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          {dot(current.dot)}
          {current.label}
          <span className={`transition-transform duration-200 ${open ? '-rotate-90' : 'rotate-90'}`}>
            <IconChevronRight size={13} stroke="var(--color-ink-muted)" strokeWidth={2.4} />
          </span>
        </button>
        {open && (
          <div
            role="listbox"
            aria-label={label}
            className="absolute right-0 top-full mt-2 z-30 min-w-[170px] bg-card ring-1 ring-line/[0.08] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.35)] rounded-[16px] p-1.5 flex flex-col gap-0.5 origin-top-right animate-[menu-in_140ms_ease-out]"
          >
            {options.map((o) => {
              const selected = o.value === value
              return (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(o.value)
                    setOpen(false)
                  }}
                  className={`flex items-center gap-2.5 rounded-[11px] px-3 py-2 text-left text-[13px] font-semibold transition-colors ${
                    selected ? 'bg-accent text-white' : 'text-ink hover:bg-card/70'
                  }`}
                >
                  {dot(o.dot)}
                  <span className="flex-grow">{o.label}</span>
                  {selected && <IconCheck size={14} stroke="currentColor" strokeWidth={2.8} />}
                </button>
              )
            })}
          </div>
        )}
      </span>
    </div>
  )
}

/** Light / dark and the colour theme, as two compact rows. */
function Appearance() {
  const [theme, setTheme] = useTheme()
  const [accent, setAccent] = useAccent()
  const dark = useIsDark()
  const themeIcon = THEMES.find((t) => t.value === theme)?.icon ?? IconSun
  const layout = useLayoutChoice()
  const canUseDesktop = useCanUseDesktop()
  return (
    <>
      <SelectRow
        icon={themeIcon}
        label="Theme"
        value={theme}
        onChange={(v) => setTheme(v as ThemeChoice)}
        options={THEMES.map(({ value, label }) => ({ value, label }))}
      />
      <SelectRow
        icon={IconPalette}
        label="Colour"
        value={accent}
        onChange={(v) => setAccent(v as AccentChoice)}
        options={ACCENTS.map(({ value, label, swatch, swatchDark }) => ({ value, label, dot: dark ? swatchDark : swatch }))}
      />
      {/* Website only (the phone app is always phone-sized); offered on a PC-sized screen. */}
      {canUseDesktop && (
        <SelectRow
          icon={IconMonitor}
          label="Layout"
          value={layout}
          onChange={(v) => setLayoutChoice(v as LayoutChoice)}
          options={[
            { value: 'auto', label: 'Automatic' },
            { value: 'desktop', label: 'Desktop view' },
            { value: 'phone', label: 'Phone view' },
          ]}
        />
      )}
    </>
  )
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (next !== confirm) {
      setError('The two new passwords don’t match')
      return
    }
    setBusy(true)
    try {
      const res = await api.post<{ token: string }>('/api/auth/change-password', { currentPassword: current, newPassword: next })
      // Other logins with the old password have ended; this one carries on with the new token.
      setToken(res.token)
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the password. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="px-4 pb-4 flex flex-col gap-3">
      <Field id="cur" label="Current password" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
      <Field id="new" label="New password" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" hint="At least 8 characters" />
      <Field id="confirm" label="Repeat new password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      {error && <div className="text-[13.5px] font-semibold text-warning-text ml-3">{error}</div>}
      <button type="submit" disabled={busy || !current || !next || !confirm} className={`${btnPrimary} py-3 text-[15px]`}>
        {busy ? 'Saving…' : 'Save new password'}
      </button>
    </form>
  )
}

/** Supervisors don't set their own password: they ask the admin, who sends a new one on WhatsApp. */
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
    return <Row icon={IconCheck} label="New password requested" value="Waiting for admin" />
  }
  return (
    <>
      <Row icon={IconLock} label="Request a new password" onClick={() => setOpen((v) => !v)} chevron={!open} />
      {open && (
        <div className="px-4 pb-4 flex flex-col gap-3">
          <div className="text-[13.5px] text-ink-muted leading-snug">
            Your admin will set a new password and send it to you on WhatsApp. Your current password keeps
            working until then.
          </div>
          {error && <div className="text-[13.5px] font-semibold text-warning-text ml-3">{error}</div>}
          <button onClick={() => void request()} disabled={busy} className={`${btnPrimary} py-3 text-[15px]`}>
            {busy ? 'Sending…' : 'Ask admin for a new password'}
          </button>
        </div>
      )}
    </>
  )
}

export function Profile() {
  const { user, logout } = useSession()
  const navigate = useNavigate()
  const { data, refetch } = useApiGet<{ user: { phone: string; passwordRequestPending?: boolean } }>('/api/auth/me')
  const queued = useQueuedUploads()
  const [changing, setChanging] = useState(false)
  const [changed, setChanged] = useState(false)

  if (!user) return null

  return (
    <TabScreen>
      <PageTitle title="Profile" />

      <div className="px-5 flex flex-col gap-4">
        <Card className="p-5 flex items-center gap-4">
          <span className="w-16 h-16 rounded-full bg-gradient-to-br from-accent-2 to-accent text-white flex items-center justify-center text-[22px] font-semibold ring-4 ring-edge/80 shadow-soft">
            {user.initials}
          </span>
          <div className="min-w-0">
            <div className="text-[20px] font-semibold truncate">{user.name}</div>
            <div className="text-[13.5px] text-ink-muted">{ROLE_LABEL[user.role]}</div>
          </div>
        </Card>

        <Card className="divide-y divide-edge/40 overflow-hidden">
          <Row icon={IconPhone} label="Phone" value={data?.user.phone ?? '…'} />
          {user.role === 'supervisor' && (
            <Row icon={IconClock} label="Bills waiting for signal" value={queued.length} />
          )}
        </Card>

        <div>
          <div className="text-[18px] font-semibold text-ink-muted leading-[1.25] mb-2 ml-1">Security</div>
          <Card className="overflow-hidden">
            {user.role === 'supervisor' ? (
              <RequestPassword pending={!!data?.user.passwordRequestPending} onRequested={refetch} />
            ) : (
                <>
                <Row
                  icon={changed ? IconCheck : IconLock}
                  label={changed ? 'Password changed' : 'Change password'}
                  onClick={() => {
                    setChanging((v) => !v)
                    setChanged(false)
                  }}
                  chevron={!changing}
                />
                {changing && (
                  <ChangePassword
                    onDone={() => {
                      setChanging(false)
                      setChanged(true)
                    }}
                  />
                )}
                </>
            )}
          </Card>
          <div className="text-[12.5px] text-ink-muted mt-2 ml-1 leading-snug">
            {user.role === 'supervisor'
              ? 'Site supervisors’ passwords are set by the admin. A new password logs the old one out on every phone.'
              : 'Forgot it? Log out and use “Forgot password?” — an admin will set a new one for you.'}
          </div>
        </div>

        <div>
          <div className="text-[18px] font-semibold text-ink-muted leading-[1.25] mb-2 ml-1">Appearance</div>
          {/* Above the cards after it, so its menus open over them. */}
          <Card className="divide-y divide-edge/40 relative z-20">
            <Appearance />
          </Card>
        </div>

        <div>
          <div className="text-[18px] font-semibold text-ink-muted leading-[1.25] mb-2 ml-1">About</div>
          <Card className="divide-y divide-edge/40 overflow-hidden">
            <Row icon={IconInfo} label="SiteVerify" value={`Updated ${__APP_BUILD_DATE__}`} />
          </Card>
        </div>

        <Card className="overflow-hidden">
          <Row
            icon={IconLogOut}
            label="Log out"
            danger
            onClick={() => {
              logout()
              navigate('/login')
            }}
          />
        </Card>
      </div>
    </TabScreen>
  )
}
