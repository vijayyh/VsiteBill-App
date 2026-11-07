import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useSession } from '../lib/session'

/** Site skyline, tower crane and a checked bill — drawn here rather than using a stock photo. On first
 *  open it builds itself (buildings rise, the crane draws in, the bill drops and is ticked), then
 *  idles gently; the steps are the `wa-*` animations in index.css (none with "reduce motion"). */
function SiteIllustration() {
  const buildings: [number, number, number, number][] = [
    [18, 150, 40, 150],
    [64, 118, 46, 182],
    [116, 170, 34, 130],
    [226, 134, 44, 166],
    [274, 176, 34, 124],
  ]
  return (
    <svg viewBox="0 0 320 300" preserveAspectRatio="xMidYMax slice" className="welcome-art w-full h-full" aria-hidden>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--color-brand-2)' }} />
          <stop offset="1" style={{ stopColor: 'var(--color-brand)' }} />
        </linearGradient>
      </defs>
      <rect width="320" height="300" fill="url(#sky)" />
      <circle className="wa-sun" cx="252" cy="62" r="26" fill="#ffffff" opacity="0.12" />
      {/* skyline */}
      <g fill="#ffffff" opacity="0.14">
        {buildings.map(([x, y, w, h], i) => (
          <rect key={x} className="wa-building" style={{ animationDelay: `${i * 90}ms` }} x={x} y={y} width={w} height={h} />
        ))}
      </g>
      {/* tower crane */}
      <g className="wa-crane" stroke="#ffffff" strokeWidth="3" opacity="0.55" fill="none" strokeLinecap="round">
        <path pathLength={1} d="M196 300 V70" />
        <path pathLength={1} d="M206 300 V70" />
        <path pathLength={1} d="M196 90 L206 110 M206 110 L196 130 M196 130 L206 150 M206 150 L196 170 M196 170 L206 190" />
        <path pathLength={1} d="M120 70 H300" />
        <path pathLength={1} d="M201 70 L201 46 L120 70 M201 46 L300 70" />
      </g>
      {/* the crane's hook and load, swaying from the jib */}
      <g className="wa-load">
        <path d="M268 70 V108" stroke="#ffffff" strokeWidth="3" opacity="0.55" strokeLinecap="round" />
        <rect x="258" y="108" width="20" height="14" rx="2" fill="#e0ab52" opacity="0.9" />
      </g>
      {/* bill card */}
      <g className="wa-card">
        <g transform="translate(58 150) rotate(-6)">
          <rect width="128" height="112" rx="14" fill="#ffffff" />
          <rect className="wa-line" style={{ animationDelay: '1250ms', fill: 'var(--color-brand)' }} x="16" y="18" width="62" height="8" rx="4" />
          <rect className="wa-line" style={{ animationDelay: '1350ms' }} x="16" y="36" width="96" height="6" rx="3" fill="#d8dce3" />
          <rect className="wa-line" style={{ animationDelay: '1430ms' }} x="16" y="50" width="80" height="6" rx="3" fill="#d8dce3" />
          <rect className="wa-line" style={{ animationDelay: '1510ms' }} x="16" y="64" width="88" height="6" rx="3" fill="#d8dce3" />
          <rect className="wa-line" style={{ animationDelay: '1600ms' }} x="16" y="84" width="44" height="10" rx="5" fill="#e8f2ec" />
        </g>
      </g>
      <g className="wa-tick">
        <circle cx="184" cy="246" r="24" fill="#1f6b3a" stroke="#ffffff" strokeWidth="4" />
        <path className="wa-tick-mark" pathLength={1} d="M173 246 l8 8 l15 -16" stroke="#ffffff" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  )
}

/** The opening screen whenever the app opens logged out, leading to the login page. Logged-in
 *  users skip straight past it to their home screen. */
export function Welcome() {
  const { user } = useSession()
  const navigate = useNavigate()

  if (user) return <Navigate to={`/${user.role}`} replace />

  return (
    <div className="flex-grow flex flex-col px-4 pt-4 pb-6 text-ink">
      {/* Tapping the picture skips straight to the login page (for anyone who's seen it before). */}
      <div
        onClick={() => navigate('/login')}
        className="flex-grow flex flex-col rounded-[28px] overflow-hidden shadow-soft bg-brand cursor-pointer"
      >
        <div className="flex-grow min-h-[260px]">
          <SiteIllustration />
        </div>
        <div className="px-6 pb-7 pt-5 text-white wa-rise" style={{ animationDelay: '1700ms' }}>
          <div className="text-[30px] font-bold leading-[1.1]">Every bill,<br />checked on site.</div>
          <div className="text-[15px] text-white/80 mt-3 leading-relaxed">
            Photograph delivery bills even without signal. The office matches them against purchase
            orders, and every bill is archived by project.
          </div>
        </div>
      </div>

      <button
        onClick={() => navigate('/login')}
        className="mt-5 w-full py-4 rounded-full bg-solid text-white text-[16px] font-semibold wa-rise transition-transform duration-150 active:scale-[0.98]"
        style={{ animationDelay: '1900ms' }}
      >
        Get started
      </button>
      <div className="text-center text-[14px] text-ink-muted mt-3.5 wa-rise" style={{ animationDelay: '2000ms' }}>
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-ink">
          Log in
        </Link>
      </div>
    </div>
  )
}
