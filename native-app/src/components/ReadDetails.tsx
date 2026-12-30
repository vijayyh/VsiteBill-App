import type { ReactNode } from 'react'
import { View } from 'react-native'
import type { DetailLine } from '../lib/bill'
import { colors, glass } from '../lib/theme'
import { ReadMark, SectionLabel } from './BillParts'
import { IconChevronRight } from './icons'
import { T } from './T'
import { Tap } from './ui'

/**
 * Same as the web app's frontend/src/components/ReadDetails.tsx: what the bill says, in a few lines,
 * on the supervisor's short form. Checking it is optional: "Check or change" opens the boxes
 * (`children`) under it.
 */
export function ReadDetails({
  lines,
  note,
  open,
  onToggle,
  children,
}: {
  lines: DetailLine[]
  /** Under the heading: how the lines came about, or why there are none. */
  note: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <View style={{ gap: 20 }}>
      <View>
        <SectionLabel
          title="Bill details"
          right={
            <T size={13} color={colors.inkMuted}>
              Optional
            </T>
          }
        />
        <View style={[glass, { borderRadius: 18, padding: 16 }]}>
          <T size={13.5} lh={1.625} color={colors.inkMuted} accessibilityLiveRegion="polite">
            {note}
          </T>
          {!open && lines.length > 0 ? (
            <View style={{ marginTop: 12, gap: 8 }}>
              {lines.map(({ label, value, mark }) => (
                <View key={label} style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                  <T size={14.5} lh={1.375} color={colors.inkMuted}>
                    {label}
                  </T>
                  <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                    <T size={14.5} lh={1.375} weight={600} numberOfLines={2} style={{ flexShrink: 1, textAlign: 'right' }}>
                      {value}
                    </T>
                    {mark !== 'read' ? <ReadMark mark={mark} /> : null}
                  </View>
                </View>
              ))}
            </View>
          ) : null}
          <Tap
            onPress={onToggle}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, marginBottom: -8, paddingVertical: 8 }}
          >
            <T size={14} weight={600} color={colors.accentInk}>
              {open ? 'Hide the details' : lines.length > 0 ? 'Check or change' : 'Type them in myself'}
            </T>
            <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
              <IconChevronRight size={15} stroke={colors.accentInk} />
            </View>
          </Tap>
        </View>
      </View>
      {open ? <View style={{ gap: 20 }}>{children}</View> : null}
    </View>
  )
}
