import { useCallback, useEffect, useRef, type ComponentType, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { IconAlertTriangle, IconCheck, IconInfo, IconSearch } from './icons'
import { useSideScroll } from '../lib/useSideScroll'

type Icon = ComponentType<{ size?: number; stroke?: string; strokeWidth?: number }>

/** Keyboard focus: a clear ring for anyone tabbing through (invisible to taps). */
const focusRing = 'outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent'

export const btnPrimary = `inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-b from-accent-2 to-accent text-white font-semibold shadow-[0_10px_24px_-12px_color-mix(in_srgb,var(--color-accent)_75%,transparent),inset_0_1px_0_rgba(255,255,255,0.18)] transition-[transform,filter] duration-150 active:scale-[0.98] hover:brightness-110 disabled:opacity-60 disabled:active:scale-100 ${focusRing}`
export const btnSecondary = `inline-flex items-center justify-center gap-2 rounded-full glass text-ink font-semibold transition-transform duration-150 active:scale-[0.98] disabled:opacity-60 ${focusRing}`

/** Frosted-glass card. */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`glass rounded-card ${className}`}>{children}</div>
}

/** Big title row for a tab screen that doesn't use the greeting header. */
export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 px-5 pt-7 pb-3">
      <div className="min-w-0">
        <h1 className="text-[30px] font-bold leading-[1.2] tracking-[-0.02em]">{title}</h1>
        {subtitle && <div className="text-[14px] text-ink-muted mt-1 leading-snug">{subtitle}</div>}
      </div>
      {right}
    </div>
  )
}

export function SectionTitle({ title, to, linkLabel = 'See all' }: { title: string; to?: string; linkLabel?: string }) {
  return (
    <div className="flex items-center justify-between mb-3">
      <h2 className="text-[19px] font-semibold leading-[1.25] tracking-[-0.01em]">{title}</h2>
      {to && (
        <Link to={to} className={`text-[13.5px] font-semibold text-accent-ink rounded-full px-2 py-1 -mr-2 hover:bg-card/50 ${focusRing}`}>
          {linkLabel}
        </Link>
      )}
    </div>
  )
}

/** A number at a glance, as a soft clay tile. */
export function StatTile({ value, label, icon: Icon, tint, to }: { value: ReactNode; label: string; icon: Icon; tint: string; to?: string }) {
  const inner = (
    <>
      <div className="flex justify-end">
        <span className={`w-8 h-8 rounded-full flex items-center justify-center ring-1 ring-edge/80 ${tint}`}>
          <Icon size={15} stroke="currentColor" strokeWidth={2.4} />
        </span>
      </div>
      <div className="text-[30px] font-bold leading-none mt-1 tracking-[-0.02em] tabular-nums">{value}</div>
      <div className="text-[12.5px] font-medium text-ink-muted mt-2 leading-tight">{label}</div>
    </>
  )
  // With `to`, the tile opens the list behind its number.
  return to ? (
    <Link to={to} className={`clay rounded-card p-3.5 block transition-transform duration-150 active:scale-[0.97] hover:brightness-[1.03] ${focusRing}`}>
      {inner}
    </Link>
  ) : (
    <div className="clay rounded-card p-3.5">{inner}</div>
  )
}

export interface TabOption<T extends string> {
  key: T
  label: string
  count?: number
  /** Tailwind classes for the dot shown before the label (status tabs). */
  dot?: string
}

/** A screen's sections as a full-width switch, like a website's nav (e.g. a bill and its payment). */
export function PageTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: TabOption<T>[]
  value: T
  onChange: (key: T) => void
}) {
  const index = Math.max(0, tabs.findIndex((t) => t.key === value))
  return (
    <div role="tablist" className="relative glass-strong rounded-full p-1 flex gap-1">
      {/* The active pill, gliding to the chosen tab (tabs are equal width, 4 px apart). */}
      <span
        aria-hidden
        className="absolute top-1 bottom-1 left-1 rounded-full bg-gradient-to-b from-accent-2 to-accent shadow-[0_8px_18px_-10px_color-mix(in_srgb,var(--color-accent)_80%,transparent),inset_0_1px_0_rgba(255,255,255,0.18)] transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
        style={{
          width: `calc((100% - 8px - ${(tabs.length - 1) * 4}px) / ${tabs.length})`,
          transform: `translateX(calc(${index} * (100% + 4px)))`,
        }}
      />
      {tabs.map((tab) => {
        const active = tab.key === value
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.key)}
            className={`relative flex-1 inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 text-[13.5px] font-bold transition-colors duration-200 ${focusRing} ${
              active ? 'text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {tab.dot && <span className={`w-1.5 h-1.5 rounded-full transition-colors duration-200 ${active ? 'bg-white' : tab.dot}`} />}
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`min-w-[20px] rounded-full px-1.5 text-[11px] font-bold leading-[18px] text-center tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-card/80 text-ink'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** Pill filter tabs: the active one is solid navy, the rest are frosted pills with a fine edge. */
export function FilterTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: TabOption<T>[]
  value: T
  onChange: (key: T) => void
}) {
  const sideScroll = useSideScroll()
  const strip = useRef<HTMLDivElement | null>(null)
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      strip.current = el
      sideScroll(el)
    },
    [sideScroll],
  )
  // A screen can open on a tab further along the strip (e.g. from Home's tiles): bring it into view,
  // and again once the counts are in, which make the tabs wider.
  const counted = tabs.some((tab) => tab.count !== undefined)
  useEffect(() => {
    const el = strip.current
    const tab = el?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!el || !tab) return
    const box = el.getBoundingClientRect()
    const t = tab.getBoundingClientRect()
    if (t.left < box.left || t.right > box.right) el.scrollTo({ left: el.scrollLeft + t.left - box.left - 20, behavior: 'smooth' })
  }, [value, counted])
  return (
    <div ref={ref} role="tablist" className="flex gap-2 overflow-x-auto px-5 scroll-px-5 py-1 [scrollbar-width:none]">
      {tabs.map((tab) => {
        const active = tab.key === value
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.key)}
            className={`flex-shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition-all duration-200 active:scale-[0.97] ${focusRing} ${
              active
                ? 'bg-gradient-to-b from-accent-2 to-accent text-white shadow-[0_8px_18px_-10px_color-mix(in_srgb,var(--color-accent)_80%,transparent)] ring-1 ring-accent'
                : 'glass text-ink-muted hover:text-ink ring-1 ring-line/[0.04]'
            }`}
          >
            {tab.dot && <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white' : tab.dot}`} />}
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`min-w-[20px] rounded-full px-1.5 text-[11px] font-bold leading-[18px] text-center tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-card/80 text-ink'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <label className="glass-strong rounded-full flex items-center gap-2.5 px-4 h-12 transition-shadow focus-within:ring-2 focus-within:ring-accent/40">
      <IconSearch size={17} stroke="var(--color-ink-muted)" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="flex-grow min-w-0 bg-transparent outline-none text-[15px] placeholder:text-ink-faint"
      />
      {value && (
        <button type="button" onClick={() => onChange('')} className="text-[13px] font-semibold text-ink-muted hover:text-ink">
          Clear
        </button>
      )}
    </label>
  )
}

/** Labelled text input in the frosted pill style. */
export function Field({
  label,
  invalid = false,
  hint,
  ...input
}: { label: ReactNode; invalid?: boolean; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label className="text-[13.5px] font-semibold text-label mb-1.5 ml-3 flex items-center gap-1.5" htmlFor={input.id}>
        {label}
      </label>
      <input
        {...input}
        /* outline, not ring: the glass utility's box-shadow would cancel a ring */
        className={`w-full rounded-[16px] glass-strong px-4 py-3 text-[14.5px] text-ink placeholder:text-ink-faint outline-solid outline-0 outline-transparent transition-[outline-color] focus:outline-2 focus:outline-accent/50 ${
          invalid ? 'outline-2 outline-warning-text/70' : ''
        }`}
      />
      {hint && <div className="text-[12.5px] text-ink-muted mt-1 ml-3">{hint}</div>}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, body }: { icon: Icon; title: string; body?: ReactNode }) {
  return (
    <Card className="px-5 py-8 flex flex-col items-center text-center desk:col-span-2">
      <span className="clay w-14 h-14 rounded-full flex items-center justify-center">
        <Icon size={23} stroke="var(--color-ink-muted)" />
      </span>
      <div className="text-[16px] font-semibold mt-3.5">{title}</div>
      {body && <div className="text-[13.5px] text-ink-muted mt-1 leading-relaxed max-w-[270px]">{body}</div>}
    </Card>
  )
}

const NOTICE = {
  warning: { icon: IconAlertTriangle, box: 'bg-warning-bg/90 ring-warning-border/60 text-warning-text' },
  info: { icon: IconInfo, box: 'bg-info-bg/90 ring-info-border/70 text-info-text' },
  success: { icon: IconCheck, box: 'bg-success-bg/90 ring-success-border/70 text-success-text' },
  danger: { icon: IconAlertTriangle, box: 'bg-danger-bg ring-danger/30 text-danger' },
} as const

/** A message about the screen (a problem, a tip, a confirmation): an icon, a coloured panel. */
export function Notice({
  tone = 'info',
  children,
  className = '',
}: {
  tone?: keyof typeof NOTICE
  children: ReactNode
  className?: string
}) {
  const { icon: Icon, box } = NOTICE[tone]
  return (
    <div
      role={tone === 'warning' || tone === 'danger' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-[14px] ring-1 px-3.5 py-3 text-[14px] font-semibold leading-snug ${box} ${className}`}
    >
      <span className="mt-px flex-shrink-0">
        <Icon size={16} stroke="currentColor" strokeWidth={2.3} />
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
