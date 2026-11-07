import { useRef, useState } from 'react'
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { colors, line, radii, ring } from '../lib/theme'
import { IconCheck, IconChevronRight } from './icons'
import { T } from './T'
import { Tap } from './ui'

// The web's Profile → Appearance dropdown (frontend/src/screens/common/Profile.tsx, SelectRow): a
// small pill showing the choice, opening a rounded menu just under it (not a full-width sheet).

export interface MenuOption {
  value: string
  label: string
  /** A colour dot before the label (the colour themes). */
  dot?: string
}

const MENU_WIDTH = 190

export function MenuSelect({ label, value, options, onChange }: { label: string; value: string; options: MenuOption[]; onChange: (value: string) => void }) {
  const anchor = useRef<View>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const { width } = useWindowDimensions()
  const current = options.find((o) => o.value === value) ?? options[0]

  function open() {
    anchor.current?.measureInWindow((x, y, w, h) => setAt({ x: Math.min(x + w - MENU_WIDTH, width - MENU_WIDTH - 12), y: y + h + 8 }))
  }

  const dot = (color?: string) => (color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null)

  return (
    <>
      {/* The pill is measured through this wrapper, to open the menu just under it. */}
      <View ref={anchor} collapsable={false}>
        <Tap
          press="scale"
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${current.label}`}
          accessibilityState={{ expanded: !!at }}
          style={styles.pill}
        >
          {dot(current.dot)}
          <T size={14} weight={600}>
            {current.label}
          </T>
          <View style={{ transform: [{ rotate: at ? '-90deg' : '90deg' }] }}>
            <IconChevronRight size={13} stroke={colors.inkMuted} strokeWidth={2.4} />
          </View>
        </Tap>
      </View>
      <Modal visible={!!at} transparent animationType="none" onRequestClose={() => setAt(null)} statusBarTranslucent>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setAt(null)} accessibilityLabel="Close menu" />
        {at ? (
          <Animated.View entering={FadeIn.duration(140)} style={[styles.menu, { left: at.x, top: at.y }]} accessibilityRole="menu">
            {options.map((o) => {
              const selected = o.value === value
              return (
                <Tap
                  key={o.value}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setAt(null)
                    if (!selected) onChange(o.value)
                  }}
                  style={[styles.option, selected && { backgroundColor: colors.accent }]}
                >
                  {dot(o.dot)}
                  <T size={14} weight={600} color={selected ? colors.white : colors.ink} style={{ flex: 1 }}>
                    {o.label}
                  </T>
                  {selected ? <IconCheck size={14} stroke={colors.white} strokeWidth={2.8} /> : null}
                </Tap>
              )
            })}
          </Animated.View>
        ) : null}
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radii.full,
    backgroundColor: colors.card,
    ...ring(1, line(0.08)),
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 6,
  },
  dot: { width: 12, height: 12, borderRadius: 6, ...ring(1, line(0.2)) },
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    padding: 6,
    gap: 2,
    borderRadius: 16,
    backgroundColor: colors.card,
    ...ring(1, line(0.08)),
    boxShadow: '0px 18px 40px -12px rgba(0, 0, 0, 0.35)',
  },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 9 },
})
