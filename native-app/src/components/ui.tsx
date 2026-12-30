import { router, type Href } from 'expo-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native'
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { accentShade, alpha, clay, colors, edge, fonts, glass, glassStrong, radii, ring, surface } from '../lib/theme'
import { Frost, FROST } from './Frost'
import { IconAlertTriangle, IconCheck, IconInfo, IconSearch, type Icon } from './icons'
import { T } from './T'

// Native versions of the web app's shared UI (frontend/src/components/ui.tsx), same sizes and colours.

/** Frosted-glass card. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[glass, { borderRadius: radii.card }, style]}>{children}</View>
}

/** A Pressable that dims slightly while pressed (the app's standard tap feedback); `press="scale"`
 *  also sinks it a touch, for buttons and tiles. */
export function Tap({ style, press, ...props }: PressableProps & { style?: StyleProp<ViewStyle>; press?: 'scale' }) {
  return (
    <Pressable
      {...props}
      style={({ pressed }) => [
        style,
        pressed && !props.disabled && (press === 'scale' ? { opacity: 0.92, transform: [{ scale: 0.97 }] } : { opacity: 0.82 }),
      ]}
    />
  )
}

/** A list item that fades up as it appears, a beat after the one above (the web's `stagger`).
 *  Off with the phone's "reduce motion" (Reanimated follows it). */
export function ItemIn({ index, style, children }: { index: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <Animated.View entering={FadeInDown.duration(380).delay(index < 8 ? index * 40 : 0)} style={style}>
      {children}
    </Animated.View>
  )
}

/** Big title row for a tab screen that doesn't use the greeting header. */
export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={s.pageTitle}>
      <View style={{ flexShrink: 1 }}>
        <T size={30} weight={700} lh={1.2} style={{ letterSpacing: -0.6 }}>
          {title}
        </T>
        {subtitle ? (
          <T size={14} color={colors.inkMuted} lh={1.4} style={{ marginTop: 4 }}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right}
    </View>
  )
}

export function SectionTitle({ title, to, linkLabel = 'See all' }: { title: string; to?: Href; linkLabel?: string }) {
  return (
    <View style={s.sectionTitle}>
      <T size={19} weight={600} lh={1.25} style={{ letterSpacing: -0.19 }}>
        {title}
      </T>
      {to ? (
        <Tap onPress={() => router.push(to)} hitSlop={8}>
          <T size={13.5} weight={600} color={colors.accentInk}>
            {linkLabel}
          </T>
        </Tap>
      ) : null}
    </View>
  )
}

export function StatTile({
  value,
  label,
  icon: IconC,
  tint,
  to,
}: {
  value: ReactNode
  label: string
  icon: Icon
  tint: { bg: string; fg: string }
  /** With `to`, the tile opens the list behind its number. */
  to?: Href
}) {
  const tile = [clay, { borderRadius: radii.card, padding: 14, flex: 1 }]
  const inner = (
    <>
      <View style={{ alignItems: 'flex-end' }}>
        <View style={[s.tileIcon, { backgroundColor: tint.bg }]}>
          <IconC size={15} stroke={tint.fg} strokeWidth={2.4} />
        </View>
      </View>
      <T size={30} weight={700} lh={1} style={{ marginTop: 4, letterSpacing: -0.56, fontVariant: ['tabular-nums'] }}>
        {value}
      </T>
      <T size={12.5} weight={500} color={colors.inkMuted} lh={1.25} style={{ marginTop: 8 }}>
        {label}
      </T>
    </>
  )
  return to ? (
    <Tap onPress={() => router.push(to)} press="scale" accessibilityRole="button" accessibilityLabel={`${value} ${label}`} style={tile}>
      {inner}
    </Tap>
  ) : (
    <View style={tile}>{inner}</View>
  )
}

export interface TabOption<K extends string> {
  key: K
  label: string
  count?: number
  /** Colour of the dot shown before the label (status tabs). */
  dot?: string
}

/** Height of `PageTabs`: its frame, padding and one line of 13.5 px text (50 px, as on the web). */
export const PAGE_TABS_HEIGHT = 1 + 4 + 10 + 20 + 10 + 4 + 1

/** A screen's sections as a full-width switch, like a website's nav (e.g. a bill and its payment). */
export function PageTabs<K extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: TabOption<K>[]
  value: K
  onChange: (key: K) => void
}) {
  // The active pill glides to the chosen tab (tabs are equal width, 4 px apart).
  const [width, setWidth] = useState(0)
  const index = Math.max(0, tabs.findIndex((t) => t.key === value))
  const pillWidth = width ? (width - 2 - 8 - (tabs.length - 1) * 4) / tabs.length : 0
  const x = useSharedValue(0)
  useEffect(() => {
    x.value = withTiming(index * (pillWidth + 4), { duration: 300, easing: Easing.bezier(0.2, 0.8, 0.2, 1) })
  }, [index, pillWidth, x])
  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  return (
    <View style={[glassStrong, s.pageTabs]} accessibilityRole="tablist" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Frost {...FROST.strong} style={{ borderRadius: radii.full }} />
      {pillWidth ? <Animated.View pointerEvents="none" style={[s.pageTabActive, s.pagePill, { width: pillWidth }, pillStyle]} /> : null}
      {tabs.map((tab) => {
        const active = tab.key === value
        return (
          <Tap
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[s.pageTab, active && !pillWidth && s.pageTabActive]}
          >
            {tab.dot ? <View style={[s.dot, { backgroundColor: active ? colors.white : tab.dot }]} /> : null}
            <T size={14.5} weight={600} lh={20 / 13.5} color={active ? colors.white : colors.inkMuted}>
              {tab.label}
            </T>
            {tab.count !== undefined ? (
              <View style={[s.pillCount, { backgroundColor: active ? 'rgba(255,255,255,0.2)' : surface(0.8) }]}>
                <T size={11} weight={600} lh={18 / 11} color={active ? colors.white : colors.ink} style={{ textAlign: 'center' }}>
                  {tab.count}
                </T>
              </View>
            ) : null}
          </Tap>
        )
      })}
    </View>
  )
}

/** Pill filter tabs: the active one is solid navy, the rest are frosted pills with a fine edge. */
export function FilterTabs<K extends string>({
  tabs,
  value,
  onChange,
  inset = 20,
}: {
  tabs: TabOption<K>[]
  value: K
  onChange: (key: K) => void
  inset?: number
}) {
  // A screen can open on a tab further along the strip (e.g. from Home's tiles): bring it into view.
  const strip = useRef<ScrollView>(null)
  const xs = useRef<Partial<Record<K, number>>>({})
  const reveal = (key: K) => {
    const x = xs.current[key]
    if (x !== undefined && x > 0) strip.current?.scrollTo({ x: Math.max(0, x - inset), animated: true })
  }
  useEffect(() => reveal(value), [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ScrollView
      ref={strip}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingHorizontal: inset, paddingVertical: 4 }}
    >
      {tabs.map((tab) => {
        const active = tab.key === value
        return (
          <Tap
            key={tab.key}
            onLayout={(e) => {
              xs.current[tab.key] = e.nativeEvent.layout.x
              if (active) reveal(tab.key)
            }}
            press="scale"
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[s.pill, active ? s.pillActive : s.pillIdle]}
          >
            {active ? <View pointerEvents="none" style={s.pillGradient} /> : null}
            {tab.dot ? <View style={[s.dot, { backgroundColor: active ? colors.white : tab.dot }]} /> : null}
            <T size={14} weight={600} color={active ? colors.white : colors.inkMuted}>
              {tab.label}
            </T>
            {tab.count !== undefined ? (
              <View style={[s.pillCount, { backgroundColor: active ? 'rgba(255,255,255,0.2)' : surface(0.8) }]}>
                <T size={11} weight={600} lh={18 / 11} color={active ? colors.white : colors.ink} style={{ textAlign: 'center' }}>
                  {tab.count}
                </T>
              </View>
            ) : null}
          </Tap>
        )
      })}
    </ScrollView>
  )
}

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <View style={[glassStrong, s.search]}>
      <IconSearch size={17} stroke={colors.inkMuted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.inkFaint}
        style={s.searchInput}
        returnKeyType="search"
      />
      {value ? (
        <Tap onPress={() => onChange('')} hitSlop={8}>
          <T size={13} weight={600} color={colors.inkMuted}>
            Clear
          </T>
        </Tap>
      ) : null}
    </View>
  )
}

/** Labelled text input in the frosted pill style. */
export function Field({
  label,
  invalid = false,
  hint,
  multiline,
  style,
  ...input
}: { label: ReactNode; invalid?: boolean; hint?: ReactNode } & TextInputProps) {
  const [focused, setFocused] = useState(false)
  return (
    <View style={[multiline && s.textareaGap, style as StyleProp<ViewStyle>]}>
      <View style={s.fieldLabel}>
        {typeof label === 'string' ? (
          <T size={13} weight={600} color={colors.label}>
            {label}
          </T>
        ) : (
          label
        )}
      </View>
      {/* The frosted box and its focus / missing outline are drawn by a wrapper: changing the outline on
          the TextInput itself makes Android drop the input's padding. Focus wins over "missing", as on the web. */}
      <View style={[glassStrong, s.inputFrame, focused ? s.inputFocused : invalid ? s.inputInvalid : null]}>
        <TextInput
          {...input}
          multiline={multiline}
          placeholderTextColor={colors.inkFaint}
          onFocus={(e) => {
            setFocused(true)
            input.onFocus?.(e)
          }}
          onBlur={(e) => {
            setFocused(false)
            input.onBlur?.(e)
          }}
          underlineColorAndroid="transparent"
          style={[s.input, multiline && s.inputMultiline]}
        />
      </View>
      {hint ? (
        <T size={12.5} color={colors.inkMuted} style={{ marginTop: 4, marginLeft: 12 }}>
          {hint}
        </T>
      ) : null}
    </View>
  )
}

export function EmptyState({ icon: IconC, title, body }: { icon: Icon; title: string; body?: ReactNode }) {
  return (
    <Card style={s.empty}>
      <View style={[clay, s.emptyIcon]}>
        <IconC size={23} stroke={colors.inkMuted} />
      </View>
      <T size={16} weight={600} style={{ marginTop: 14, textAlign: 'center' }}>
        {title}
      </T>
      {body ? (
        <T size={13.5} color={colors.inkMuted} lh={1.625} style={{ marginTop: 4, textAlign: 'center', maxWidth: 260 }}>
          {body}
        </T>
      ) : null}
    </Card>
  )
}

/** The web's `btnPrimary`: navy pill with a soft navy shadow. */
export function PrimaryButton({
  children,
  style,
  disabled,
  ...props
}: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Tap {...props} press="scale" disabled={disabled} style={[s.btnPrimary, disabled && { opacity: 0.6 }, style]}>
      {children}
    </Tap>
  )
}

/** The web's `btnSecondary`: frosted pill. */
export function SecondaryButton({
  children,
  style,
  disabled,
  ...props
}: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Tap {...props} press="scale" disabled={disabled} style={[glass, s.btnSecondary, disabled && { opacity: 0.6 }, style]}>
      {children}
    </Tap>
  )
}

const NOTICE = {
  warning: { icon: IconAlertTriangle, bg: alpha(colors.warningBg, 0.9), line: alpha(colors.warningBorder, 0.6), fg: colors.warningText },
  info: { icon: IconInfo, bg: alpha(colors.infoBg, 0.9), line: alpha(colors.infoBorder, 0.7), fg: colors.infoText },
  success: { icon: IconCheck, bg: alpha(colors.successBg, 0.9), line: alpha(colors.successBorder, 0.7), fg: colors.successText },
  danger: { icon: IconAlertTriangle, bg: colors.dangerBg, line: alpha(colors.danger, 0.3), fg: colors.danger },
} as const

/** The web's `Notice`: a message about the screen (a problem, a tip, a confirmation) with an icon. */
export function Notice({ tone = 'info', children, style }: { tone?: keyof typeof NOTICE; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { icon: IconC, bg, line, fg } = NOTICE[tone]
  return (
    <View
      accessibilityRole={tone === 'warning' || tone === 'danger' ? 'alert' : 'text'}
      style={[s.notice, { backgroundColor: bg, ...ring(1, line) }, style]}
    >
      <View style={{ marginTop: 1 }}>
        <IconC size={16} stroke={fg} strokeWidth={2.3} />
      </View>
      <T size={14} weight={600} lh={1.375} color={fg} style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  )
}

export const s = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  pageTitle: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 12,
  },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  tileIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...ring(1, edge(0.8)),
  },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radii.full, paddingHorizontal: 14, paddingVertical: 8 },
  pillActive: {
    backgroundColor: colors.accent,
    ...ring(1, colors.accent),
    boxShadow: `0px 8px 18px -10px ${accentShade(0.8)}`,
  },
  pillIdle: glass,
  // The selected pill's gradient is its own layer, added and removed with the selection. Switching
  // the gradient on and off on the pill itself crashed Android (React Native 0.86 then draws a
  // gradient with no colours: IllegalArgumentException in LinearGradient).
  pillGradient: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    borderRadius: radii.full,
    experimental_backgroundImage: `linear-gradient(to bottom, ${colors.accentLight}, ${colors.accent})`,
  },
  pageTabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: radii.full, backgroundColor: 'transparent' },
  pageTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radii.full, paddingVertical: 10 },
  pageTabActive: {
    backgroundColor: colors.accent,
    experimental_backgroundImage: `linear-gradient(to bottom, ${colors.accentLight}, ${colors.accent})`,
    boxShadow: `0px 8px 18px -10px ${accentShade(0.8)}, inset 0px 1px 0px rgba(255, 255, 255, 0.18)`,
  },
  pagePill: { position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: radii.full },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pillCount: { minWidth: 20, borderRadius: radii.full, paddingHorizontal: 6 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radii.full, paddingHorizontal: 16, height: 48 },
  searchInput: { flex: 1, fontFamily: fonts[400], fontSize: 15, color: colors.ink, paddingVertical: 0 },
  fieldLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6, marginLeft: 12 },
  input: {
    backgroundColor: 'transparent',
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: fonts[400],
    fontSize: 15,
    color: colors.ink,
  },
  // The web's two-row textarea: 14 px text, two 1.5 line-height rows plus the 12 px top and bottom padding.
  inputMultiline: { fontSize: 15, lineHeight: 21, minHeight: 2 * 21 + 24, textAlignVertical: 'top' },
  // A browser leaves 6.4 px under a textarea (it sits on the text baseline); keep the same space.
  textareaGap: { marginBottom: 6.4 },
  inputFrame: { borderRadius: 16 },
  inputFocused: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: alpha(colors.accentInk, 0.5) },
  inputInvalid: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: alpha(colors.warningText, 0.7) },
  empty: { paddingHorizontal: 20, paddingVertical: 32, alignItems: 'center' },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radii.full,
    backgroundColor: colors.accent,
    experimental_backgroundImage: `linear-gradient(to bottom, ${colors.accentLight}, ${colors.accent})`,
    boxShadow: `0px 10px 24px -12px ${accentShade(0.75)}, inset 0px 1px 0px rgba(255, 255, 255, 0.18)`,
  },
  btnSecondary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radii.full },
})
