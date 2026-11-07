import { useEffect, useState, type ComponentType } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { IconBack, IconChevronRight, IconClipboardCheck, IconTruck } from '../components/icons'
import { Notice } from '../components/ui'
import { DEMO_CREDENTIALS, useSession } from '../lib/session'

type Icon = ComponentType<{ size?: number; stroke?: string; strokeWidth?: number }>

const ROLES: { role: 'supervisor' | 'accountant'; title: string; body: string; icon: Icon }[] = [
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

/** "Try the demo" from the login screen: pick a role and go in with its shared demo account. */
export function Demo() {
  const { login } = useSession()
  const navigate = useNavigate()
  const [busy, setBusy] = useState<'supervisor' | 'accountant' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // A login that takes this long is the free-plan server waking up, not a fault: say so.
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!busy) return
    const timer = window.setTimeout(() => setSlow(true), 5000)
    return () => {
      window.clearTimeout(timer)
      setSlow(false)
    }
  }, [busy])

  async function tryRole(role: 'supervisor' | 'accountant') {
    setError(null)
    setBusy(role)
    try {
      const creds = DEMO_CREDENTIALS[role]
      const user = await login(creds.phone, creds.password)
      navigate(`/${user.role}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex-grow flex flex-col px-6 pt-6 pb-8 text-ink">
      <Link to="/login" aria-label="Back to log in" className="w-11 h-11 rounded-full glass-strong flex items-center justify-center">
        <IconBack size={20} />
      </Link>

      <div className="flex-grow flex flex-col justify-center py-8">
        <div className="text-[30px] font-bold leading-tight tracking-[-0.02em]">Try the demo</div>
        <div className="text-[15px] text-ink-muted leading-relaxed mt-1.5 mb-6">
          Pick a role to look around. The demo is shared with everyone trying it, so please don’t send
          real bills.
        </div>

        <div className="flex flex-col gap-3 stagger">
          {ROLES.map(({ role, title, body, icon: RoleIcon }) => (
            <button
              key={role}
              onClick={() => void tryRole(role)}
              disabled={busy !== null}
              className="glass rounded-[22px] p-4 flex items-center gap-4 text-left transition-transform duration-150 active:scale-[0.98] disabled:opacity-60"
            >
              <span className="w-12 h-12 rounded-full bg-gradient-to-br from-accent-2 to-accent flex items-center justify-center flex-shrink-0 shadow-soft">
                <RoleIcon size={22} stroke="#FFFFFF" />
              </span>
              <span className="flex-grow min-w-0">
                <span className="block text-[16px] font-semibold">{busy === role ? 'Opening…' : title}</span>
                <span className="block text-[13.5px] text-ink-muted leading-snug mt-0.5">{body}</span>
              </span>
              <IconChevronRight size={18} stroke="var(--color-ink-faint)" />
            </button>
          ))}
        </div>

        {error && (
          <Notice tone="warning" className="mt-4">
            {error}
          </Notice>
        )}
        {slow && (
          <div className="text-[13.5px] text-ink-muted text-center mt-4 leading-snug" role="status">
            The server is waking up. The first login of the day can take up to a minute.
          </div>
        )}
      </div>

      <div className="text-[13px] text-ink-faint text-center">
        Have an account? <Link to="/login" className="font-semibold text-accent-ink">Log in</Link>
      </div>
    </div>
  )
}
