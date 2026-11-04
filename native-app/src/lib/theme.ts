import * as SecureStore from 'expo-secure-store'
import { Appearance, type TextStyle, type ViewStyle } from 'react-native'

// Design tokens, copied value-for-value from the web app's frontend/src/index.css so both apps
// look the same. Change a value here and in index.css together.
//
// Light / dark and the colour theme are picked in Profile → Appearance (lib/appearance.ts) and
// saved on the phone. They're read once here, as the app starts, so every screen's styles are built
// with the right colours; changing them restarts the app's screens (about a second).

export type ThemeChoice = 'light' | 'dark' | 'system'
export type AccentChoice = 'navy' | 'petrol' | 'evergreen' | 'graphite' | 'terracotta'
export const THEME_KEY = 'siteverify.theme'
export const ACCENT_KEY = 'siteverify.accent'

function saved(key: string) {
  try {
    return SecureStore.getItem(key)
  } catch {
    return null
  }
}

const savedTheme = saved(THEME_KEY)
const savedAccent = saved(ACCENT_KEY)
export const themeChoice: ThemeChoice = savedTheme === 'dark' || savedTheme === 'system' ? savedTheme : 'light'
export const isDark = themeChoice === 'dark' || (themeChoice === 'system' && Appearance.getColorScheme() === 'dark')

/** Each colour theme's fill (white text on it), its lighter gradient end, and its text colour for
 *  links and icons, in light and in dark (index.css `[data-accent]`). Navy is the default. */
export const ACCENTS: Record<AccentChoice, { label: string; light: [string, string, string]; dark: [string, string, string] }> = {
  navy: { label: 'Navy', light: ['#1a3c5e', '#2f5f8a', '#1a3c5e'], dark: ['#2f6aa6', '#3672b0', '#8dbbe8'] },
  petrol: { label: 'Petrol', light: ['#0e4d59', '#15707f', '#0e4d59'], dark: ['#17707f', '#1a7a89', '#7fd3df'] },
  evergreen: { label: 'Evergreen', light: ['#1e4b3a', '#2d6b52', '#1e4b3a'], dark: ['#276b51', '#318262', '#8fd8b5'] },
  graphite: { label: 'Graphite', light: ['#2b3036', '#454c55', '#9a5c00'], dark: ['#5a6470', '#6a7480', '#f2b45c'] },
  terracotta: { label: 'Terracotta', light: ['#8c3b2a', '#a84e3a', '#8c3b2a'], dark: ['#a3482f', '#b5563d', '#f4a78f'] },
}
export const accentChoice: AccentChoice = savedAccent && savedAccent in ACCENTS ? (savedAccent as AccentChoice) : 'navy'
const [accent, accentLight, accentInk] = ACCENTS[accentChoice][isDark ? 'dark' : 'light']
// The colour theme at its deep, light-theme value in both themes (the web's --color-brand), for
// large brand surfaces such as the Welcome picture.
const [brand, brandLight] = ACCENTS[accentChoice].light

const LIGHT = {
  bg: '#f5f5f2',
  surface: '#ffffff',
  surfaceAlt: '#ececE8',

  ink: '#1e2320',
  inkMuted: '#6b6f6b',
  inkFaint: '#9ba09b',
  label: '#4c514e',

  border: '#e2e2de',
  borderStrong: '#d8d9d4',

  forest: '#2b5d3e',
  clay: '#8a5300',

  successBg: '#e8f2ec',
  successBorder: '#b7d8c3',
  successText: '#1f6b3a',
  warningBg: '#fdf2e0',
  warningBorder: '#e0ab52',
  warningText: '#8a5300',
  infoBg: '#e9eff6',
  infoBorder: '#bccbdc',
  infoText: '#1a3c5e',
  avatarBg: '#e8ecef',
  danger: '#c23b3b',
  dangerBg: '#fbe9e9',
  badge: '#d64545',

  pageTop: '#eaf0f7',
  pageBottom: '#f3eff6',
  /** Raised chips, icon bubbles and sheets; the bright hairline edge of glass; faint hairlines. */
  card: '#ffffff',
  edge: '#ffffff',
  line: '#000000',
  /** Dark fills with white on them (the Welcome button, small badges). */
  solid: '#1e2320',
}

const DARK: typeof LIGHT = {
  bg: '#0e141b',
  surface: '#18212b',
  surfaceAlt: '#202a35',

  ink: '#e9eef3',
  inkMuted: '#a1acb8',
  inkFaint: '#6f7b88',
  label: '#bcc6d0',

  border: '#2a3440',
  borderStrong: '#364250',

  forest: '#4f9a6b',
  clay: '#d0913a',

  successBg: '#16301f',
  successBorder: '#2f6a45',
  successText: '#82d4a0',
  warningBg: '#352812',
  warningBorder: '#8a6a2a',
  warningText: '#f2c072',
  infoBg: '#16283b',
  infoBorder: '#2e4a68',
  infoText: '#a3c8ee',
  avatarBg: '#24303c',
  danger: '#f08080',
  dangerBg: '#3a1c1f',
  badge: '#e05555',

  pageTop: '#0c131b',
  pageBottom: '#141824',
  card: '#1c2632',
  edge: '#3a4756',
  line: '#ffffff',
  solid: '#2c3948',
}

export const colors = {
  ...(isDark ? DARK : LIGHT),
  /** The colour theme's fill: buttons, active tabs (white text on it). */
  accent,
  /** The lighter end of its gradients. */
  accentLight,
  /** The colour theme as text or an icon on the page (links, icons in bubbles). */
  accentInk,
  /** The colour theme at its deep value in light and dark: large brand surfaces (Welcome). */
  brand,
  brandLight,
  white: '#ffffff',
  cameraBg: '#14161a',
  cameraSurface: '#23282c',
}

/** `#rrggbb` at some opacity, as `rgba()`. */
export function alpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

/** The web's `bg-card/NN`: a raised chip or bubble, see-through by `a`. */
export const surface = (a: number) => alpha(colors.card, a)
/** The web's `ring-edge/NN`: glass's bright edge (a faint line in dark). */
export const edge = (a: number) => (isDark ? alpha('#ffffff', Math.min(0.14, a * 0.16)) : alpha('#ffffff', a))
/** The web's `line/[NN]`: a faint hairline, dark on light and light on dark. */
export const line = (a: number) => alpha(colors.line, isDark ? Math.min(1, a * 1.4) : a)
/** Shadows and focus outlines tinted with the colour theme (were navy); plain black in dark. */
export const accentShade = (a: number) => (isDark ? alpha('#000000', Math.min(0.85, a + 0.1)) : alpha(colors.accent, a))

export const radii = {
  field: 12,
  btn: 12,
  card: 18,
  cta: 20,
  sheet: 24,
  chip: 8,
  full: 999,
} as const

/** Tailwind's `shadow-soft` utility from index.css. */
export const shadowSoft = `0px 1px 2px ${accentShade(0.05)}, 0px 8px 24px -14px ${accentShade(0.22)}`

/**
 * Tailwind's `ring-{width} ring-{color}`: a line drawn just outside the element's edge, following its
 * rounded corners and taking no layout space (a border would sit inside and shrink the element).
 */
export function ring(width: number, color: string) {
  return { outlineWidth: width, outlineStyle: 'solid', outlineColor: color } as const
}

/** `glass`: translucent panel with a bright hairline edge and a soft drop shadow. */
export const glass = {
  backgroundColor: isDark ? 'rgba(28, 38, 50, 0.62)' : 'rgba(255, 255, 255, 0.58)',
  borderWidth: 1,
  borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.75)',
  boxShadow: `inset 0px 1px 0px ${isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.7)'}, 0px 10px 30px -16px ${accentShade(0.3)}`,
} as const satisfies ViewStyle

/** `glass-strong`: more opaque, for bars and inputs that need contrast with what scrolls under them. */
export const glassStrong = {
  backgroundColor: isDark ? 'rgba(30, 41, 54, 0.86)' : 'rgba(255, 255, 255, 0.8)',
  borderWidth: 1,
  borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(255, 255, 255, 0.85)',
  boxShadow: `inset 0px 1px 0px ${isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.8)'}, 0px 10px 30px -16px ${accentShade(0.3)}`,
} as const satisfies ViewStyle

/** `clay`: a soft, slightly puffy tile (light from above, a shade underneath), for stat tiles. */
export const clay = {
  backgroundColor: isDark ? 'rgba(34, 45, 58, 0.95)' : 'rgba(250, 251, 253, 0.92)',
  borderWidth: 1,
  borderColor: glass.borderColor,
  boxShadow: isDark
    ? 'inset 0px 1px 1px rgba(255, 255, 255, 0.08), inset 0px -3px 6px rgba(0, 0, 0, 0.3), 0px 14px 28px -16px rgba(0, 0, 0, 0.8)'
    : `inset 0px 2px 1px rgba(255, 255, 255, 0.95), inset 0px -3px 6px ${alpha(accent, 0.07)}, 0px 14px 28px -16px ${alpha(accent, 0.38)}, 0px 2px 4px -2px ${alpha(accent, 0.12)}`,
} as const satisfies ViewStyle

/** `bg-page`: soft colour patches behind everything (fixed while content scrolls). */
const wash = (hex: string, a: number) => `${alpha(hex, a)}, ${alpha(hex, 0)}`
export const pageBackground =
  `radial-gradient(60% 38% at 8% 0%, ${wash(accentLight, isDark ? 0.24 : 0.32)} 70%), ` +
  `radial-gradient(48% 32% at 100% 16%, ${wash('#b06d12', isDark ? 0.08 : 0.16)} 70%), ` +
  `radial-gradient(55% 38% at 0% 72%, ${wash('#3f7d57', isDark ? 0.1 : 0.16)} 70%), ` +
  `radial-gradient(60% 40% at 100% 100%, ${wash('#7a60b0', isDark ? 0.14 : 0.18)} 70%), ` +
  `linear-gradient(180deg, ${colors.pageTop} 0%, ${colors.pageBottom} 100%)`

/** The colour theme's gradient (navy by default): avatars, the raised nav button, primary call-outs. */
export const navyGradient = `linear-gradient(to bottom right, ${colors.accentLight}, ${colors.accent})`

/** IBM Plex Sans, as on the web. React Native needs one font family per weight. */
export const fonts = {
  400: 'IBMPlexSans_400Regular',
  500: 'IBMPlexSans_500Medium',
  600: 'IBMPlexSans_600SemiBold',
  700: 'IBMPlexSans_700Bold',
  /** Notes are shown in italic on the web; load the real italic face rather than a slanted fake. */
  italic: 'IBMPlexSans_400Regular_Italic',
} as const
export type Weight = 400 | 500 | 600 | 700

export function font(weight: Weight = 400): TextStyle {
  return { fontFamily: fonts[weight] }
}
