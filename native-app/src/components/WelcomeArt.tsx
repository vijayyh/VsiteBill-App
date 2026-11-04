import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { colors } from '../lib/theme'

// The Welcome screen's site drawing (skyline, tower crane, a checked bill) — the same drawing as
// the web's (frontend/src/screens/Welcome.tsx). Once the opening animation is over it builds
// itself: buildings rise, the crane comes in, the bill drops and is ticked; then it idles (the
// load sways, the card floats, the sun glows), as on the web (index.css `wa-*`). Each moving part
// is its own layer of the same drawing. With "reduce motion" on the phone it's shown finished.

const NO_REDUCE = { reduceMotion: ReduceMotion.Never }

const BUILDINGS: [number, number, number, number][] = [
  [18, 150, 40, 150],
  [64, 118, 46, 182],
  [116, 170, 34, 130],
  [226, 134, 44, 166],
  [274, 176, 34, 124],
]

/** One part of the drawing on its own layer, so it can move by itself. */
function Layer({ style, children }: { style?: ComponentProps<typeof Animated.View>['style']; children: ReactNode }) {
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg viewBox="0 0 320 300" preserveAspectRatio="xMidYMax slice" width="100%" height="100%">
        {children}
      </Svg>
    </Animated.View>
  )
}

/** A building, growing up from the bottom edge it stands on. */
function Building({ x, y, w, h, rise }: { x: number; y: number; w: number; h: number; rise: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: rise.value }] }))
  return (
    <Layer style={[style, { transformOrigin: 'bottom' }]}>
      <Rect x={x} y={y} width={w} height={h} fill="#ffffff" opacity={0.14} />
    </Layer>
  )
}

export function WelcomeArt({ play }: { play: boolean }) {
  const reduce = useReducedMotion()
  const [box, setBox] = useState({ w: 0, h: 0 })
  const r0 = useSharedValue(0)
  const r1 = useSharedValue(0)
  const r2 = useSharedValue(0)
  const r3 = useSharedValue(0)
  const r4 = useSharedValue(0)
  const rise = [r0, r1, r2, r3, r4]
  const crane = useSharedValue(0)
  const sway = useSharedValue(0)
  const card = useSharedValue(0)
  const float = useSharedValue(0)
  const tick = useSharedValue(0)
  const glow = useSharedValue(0)
  const ready = box.w > 0

  useEffect(() => {
    if (!play || !ready) return
    if (reduce) {
      for (const v of [r0, r1, r2, r3, r4, crane, card, tick]) v.value = 1
      return
    }
    const out = Easing.bezier(0.2, 0.8, 0.2, 1)
    const swing = Easing.inOut(Easing.sin)
    ;[r0, r1, r2, r3, r4].forEach((v, i) => (v.value = withDelay(i * 90, withTiming(1, { duration: 700, easing: out, ...NO_REDUCE }))))
    crane.value = withDelay(350, withTiming(1, { duration: 900, easing: out, ...NO_REDUCE }))
    sway.value = withDelay(
      1400,
      withRepeat(withSequence(withTiming(1, { duration: 1800, easing: swing }), withTiming(-1, { duration: 1800, easing: swing })), -1),
    )
    card.value = withDelay(850, withSpring(1, { damping: 11, stiffness: 120, ...NO_REDUCE }))
    float.value = withDelay(2600, withRepeat(withTiming(1, { duration: 2500, easing: swing }), -1, true))
    tick.value = withDelay(1700, withSpring(1, { damping: 9, stiffness: 180, ...NO_REDUCE }))
    glow.value = withRepeat(withTiming(1, { duration: 2250, easing: swing }), -1, true)
  }, [play, ready, reduce, r0, r1, r2, r3, r4, crane, sway, card, float, tick, glow])

  // The drawing's coordinates to this box's pixels (it covers the box from the bottom), for pivots.
  const k = Math.max(box.w / 320, box.h / 300) || 1
  const pivot = (x: number, y: number) => ({
    transformOrigin: [(box.w - 320 * k) / 2 + x * k, box.h - 300 * k + y * k, 0] as [number, number, number],
  })

  const craneStyle = useAnimatedStyle(() => ({ opacity: crane.value, transform: [{ translateY: (1 - crane.value) * 40 * k }] }))
  const loadStyle = useAnimatedStyle(() => ({ opacity: crane.value, transform: [{ rotate: `${sway.value * 2.5}deg` }] }))
  const cardStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, card.value * 1.6),
    transform: [{ translateY: (1 - card.value) * -46 * k - float.value * 3 * k }, { rotate: `${(1 - card.value) * -8}deg` }],
  }))
  const tickStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, tick.value * 2), transform: [{ scale: 0.3 + tick.value * 0.7 }] }))
  const sunStyle = useAnimatedStyle(() => ({ opacity: 1 + glow.value * 0.5, transform: [{ scale: 1 + glow.value * 0.12 }] }))

  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <Layer>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.brandLight} />
            <Stop offset="1" stopColor={colors.brand} />
          </LinearGradient>
        </Defs>
        <Rect width="320" height="300" fill="url(#sky)" />
      </Layer>
      <Layer style={[sunStyle, pivot(252, 62)]}>
        <Circle cx="252" cy="62" r="26" fill="#ffffff" opacity={0.12} />
      </Layer>
      {BUILDINGS.map(([x, y, w, h], i) => (
        <Building key={x} x={x} y={y} w={w} h={h} rise={rise[i]} />
      ))}
      <Layer style={craneStyle}>
        <G stroke="#ffffff" strokeWidth={3} opacity={0.55} fill="none" strokeLinecap="round">
          <Path d="M196 300 V70" />
          <Path d="M206 300 V70" />
          <Path d="M196 90 L206 110 M206 110 L196 130 M196 130 L206 150 M206 150 L196 170 M196 170 L206 190" />
          <Path d="M120 70 H300" />
          <Path d="M201 70 L201 46 L120 70 M201 46 L300 70" />
        </G>
      </Layer>
      {/* The crane's hook and load, swaying from the jib. */}
      <Layer style={[loadStyle, pivot(268, 70)]}>
        <Path d="M268 70 V108" stroke="#ffffff" strokeWidth={3} opacity={0.55} strokeLinecap="round" />
        <Rect x="258" y="108" width="20" height="14" rx="2" fill="#e0ab52" opacity={0.9} />
      </Layer>
      <Layer style={[cardStyle, pivot(122, 206)]}>
        <G transform="translate(58 150) rotate(-6)">
          <Rect width="128" height="112" rx="14" fill="#ffffff" />
          <Rect x="16" y="18" width="62" height="8" rx="4" fill={colors.brand} />
          <Rect x="16" y="36" width="96" height="6" rx="3" fill="#d8dce3" />
          <Rect x="16" y="50" width="80" height="6" rx="3" fill="#d8dce3" />
          <Rect x="16" y="64" width="88" height="6" rx="3" fill="#d8dce3" />
          <Rect x="16" y="84" width="44" height="10" rx="5" fill="#e8f2ec" />
        </G>
      </Layer>
      <Layer style={[tickStyle, pivot(184, 246)]}>
        <Circle cx="184" cy="246" r="24" fill="#1f6b3a" stroke="#ffffff" strokeWidth={4} />
        <Path d="M173 246 l8 8 l15 -16" stroke="#ffffff" strokeWidth={4.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Layer>
    </View>
  )
}
