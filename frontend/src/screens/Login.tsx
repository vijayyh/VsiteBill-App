import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DEMO_CREDENTIALS, useSession } from '../lib/session'
import { IconClipboardCheck, IconTruck } from '../components/icons'
import { Notice, btnPrimary } from '../components/ui'

// The last phone number typed on this device, so next time only the password is needed.
// Never the password itself.
const LAST_PHONE_KEY = 'siteverify.lastPhone'

function lastPhone() {
  try {
    return localStorage.getItem(LAST_PHONE_KEY) || '+91 '
  } catch {
    return '+91 '
  }
}

export function Login() {
  const { login, expired } = useSession()
  const navigate = useNavigate()
  const [phone, setPhone] = useState(lastPhone)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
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

  async function attemptLogin(phoneValue: string, passwordValue: string, remember = true) {
    setError(null)
    setBusy(true)
    try {
      const user = await login(phoneValue, passwordValue)
      if (remember) {
        try {
          localStorage.setItem(LAST_PHONE_KEY, phoneValue.trim())
        } catch {
          // storage blocked: they type it next time
        }
      }
      navigate(`/${user.role}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    attemptLogin(phone, password)
  }

  function handleDemo(role: 'supervisor' | 'accountant') {
    const creds = DEMO_CREDENTIALS[role]
    setPhone(creds.phone)
    attemptLogin(creds.phone, creds.password, false)
  }

  const fieldClass =
    'w-full rounded-full glass-strong px-5 py-3.5 text-[14.5px] text-ink placeholder:text-ink-faint outline-solid outline-0 outline-transparent transition-[outline-color] focus:outline-2 focus:outline-accent/50'
  const demoClass =
    'flex items-center justify-center gap-2 py-3 px-2 rounded-full glass text-[12.5px] font-semibold text-ink transition-transform duration-150 active:scale-[0.97] disabled:opacity-60'

  return (
    <div className="flex-grow flex flex-col justify-center px-6 py-8 text-ink">
      <div className="flex items-center gap-2.5 mb-8">
        <img src="/favicon.svg" alt="" width={44} height={44} className="w-11 h-11 flex-shrink-0 drop-shadow-[0_6px_10px_color-mix(in_srgb,var(--color-accent)_28%,transparent)]" />
        <div>
          <div className="text-[17px] font-bold leading-tight">SiteVerify</div>
          <div className="text-xs text-ink-muted mt-0.5">KH &amp; Sustaniq sites</div>
        </div>
      </div>

      <h1 className="text-[30px] font-bold leading-tight tracking-[-0.02em]">Welcome back</h1>
      <div className="text-[14px] text-ink-muted mt-1.5 mb-7">Log in with the phone number your admin registered.</div>
      {expired && !error && (
        <Notice tone="warning" className="-mt-3 mb-5">
          You’ve been logged out (your login expired or your password was changed). Please log in again. Bills waiting for signal are kept and send after you log in.
        </Notice>
      )}

      <form onSubmit={handleLogin} className="glass rounded-[24px] p-4 pt-5 flex flex-col gap-4 mb-[22px]">
        <div>
          <label className="text-[12.5px] font-semibold text-label mb-1.5 ml-4 block" htmlFor="phone">
            Phone number
          </label>
          <input
            id="phone"
            type="tel"
            inputMode="tel"
            autoComplete="username"
            className={fieldClass}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <div className="text-[11px] text-ink-faint mt-1.5 ml-4">With or without +91 and spaces.</div>
        </div>
        <div>
          <label className="text-[12.5px] font-semibold text-label mb-1.5 ml-4 block" htmlFor="pass">
            Password
          </label>
          <div className="relative">
            <input
              id="pass"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              className={`${fieldClass} pr-16`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="········"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-3 py-1.5 text-[12px] font-semibold text-ink-muted hover:text-ink hover:bg-card/50"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {error && <Notice tone="danger" className="-mt-1">{error}</Notice>}

        <Link to="/forgot-password" className="self-end text-[12.5px] font-semibold text-accent-ink -mt-2 mr-2">
          Forgot password?
        </Link>

        <button
          type="submit"
          disabled={busy}
          className={`${btnPrimary} w-full py-4 text-[15px] mt-1`}
        >
          {busy ? 'Logging in…' : 'Log in'}
        </button>
        {slow && (
          <div className="text-[12.5px] text-ink-muted text-center -mt-1 leading-snug" role="status">
            The server is waking up. The first login of the day can take up to a minute.
          </div>
        )}
      </form>

      <div className="flex items-center gap-2.5 my-[18px]">
        <div className="flex-grow h-px bg-border-strong" />
        <div className="text-[11px] text-ink-faint font-semibold tracking-wide">OR TRY A DEMO ROLE</div>
        <div className="flex-grow h-px bg-border-strong" />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          onClick={() => handleDemo('supervisor')}
          disabled={busy}
          className={demoClass}
        >
          <IconTruck size={15} stroke="var(--color-accent-ink)" />
          Site Supervisor
        </button>
        <button
          onClick={() => handleDemo('accountant')}
          disabled={busy}
          className={demoClass}
        >
          <IconClipboardCheck size={15} stroke="var(--color-accent-ink)" />
          Office / Accountant
        </button>
      </div>
    </div>
  )
}
