import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { changeLabel, changeValue } from '../lib/bill'
import { formatDateTime } from '../lib/format'
import type { Role } from '../lib/session'
import { colors, edge, glass, ring, surface } from '../lib/theme'
import type { BillChange, BillHistoryEntry } from '../lib/types'
import { IconBill, IconCamera, IconCheck, IconChevronRight, IconPencil } from './icons'
import { T } from './T'
import { Tap } from './ui'

// Same as the web app's bill history (frontend/src/components/BillHistory.tsx).

const ROLE_LABEL: Record<Role, string> = { supervisor: 'Supervisor', accountant: 'Office', admin: 'Admin' }

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

function summary(entry: BillHistoryEntry, readLater: boolean) {
  const n = entry.changes.length
  if (entry.action === 'payment') return `Approved for payment · ${entry.changes[0]?.to ?? ''} added to the payment sheet`
  if (entry.action === 'edited') return `Changed ${count(n, 'value', 'values')}`
  if (entry.action === 'read') return `Photo read after the bill arrived${n > 0 ? ` · ${count(n, 'value', 'values')} typed differently` : ''}`
  if (!entry.fromReading) return readLater ? 'Sent before the photo was read' : 'Sent · typed in by hand'
  if (n === 0) return 'Sent · kept everything as the photo read it'
  return `Sent · changed ${count(n, 'value', 'values')} from what the photo read`
}

function ChangeLine({ change }: { change: BillChange }) {
  const label = changeLabel(change.field)
  const from = changeValue(change.field, change.from)
  const to = changeValue(change.field, change.to)
  const wholeRow = /^items\.\d+$/.test(change.field)
  const added = change.from === null
  return (
    <View style={styles.change}>
      <T size={12} weight={600} color={colors.label}>
        {wholeRow ? `${label} ${added ? 'added' : 'removed'}` : label}
      </T>
      {wholeRow ? (
        <T size={13} lh={1.375} weight={added ? 600 : 400} color={added ? colors.ink : colors.inkMuted} style={!added && styles.struck}>
          {added ? to : from}
        </T>
      ) : (
        <T size={13} lh={1.375}>
          <T size={13} color={colors.inkMuted} style={styles.struck}>
            {from}
          </T>
          <T size={13} color={colors.inkFaint}>
            {'  →  '}
          </T>
          <T size={13} weight={600}>
            {to}
          </T>
        </T>
      )}
    </View>
  )
}

/**
 * Who sent the bill and every save since, newest first, with each value from → to: what the
 * supervisor changed from the photo reading, and what the office changed after. For the office
 * and admins (the API doesn't show it to supervisors).
 *
 * It is a button that opens and closes, closed to begin with: a long history otherwise pushes
 * everything under it far down the screen.
 */
export function BillHistory({ history }: { history: BillHistoryEntry[] | undefined }) {
  const [open, setOpen] = useState(false)
  const changes = history?.reduce((total, entry) => total + entry.changes.length, 0) ?? 0
  const saves = history?.length ?? 0
  const note =
    history === undefined ? 'Loading…' : saves === 0 ? 'Nothing recorded' : `${count(saves, 'save', 'saves')} · ${count(changes, 'change', 'changes')}`
  return (
    <View>
      <Tap
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={[glass, styles.toggle]}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={16} weight={600} lh={1.25}>
            History
          </T>
          <T size={13} color={colors.inkMuted} numberOfLines={1} style={{ marginTop: 2 }}>
            Who changed what · {note}
          </T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T size={13.5} weight={600} color={colors.accentInk}>
            {open ? 'Hide' : 'Show'}
          </T>
          <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
            <IconChevronRight size={16} stroke={colors.accentInk} />
          </View>
        </View>
      </Tap>
      {open ? (
      <View style={[glass, styles.card, { marginTop: 8 }]}>
        {history === undefined ? (
          <T size={13.5} color={colors.inkMuted}>
            Loading…
          </T>
        ) : null}
        {history?.length === 0 ? (
          <T size={13.5} lh={1.625} color={colors.inkMuted}>
            Nothing recorded: this bill was sent before changes were tracked.
          </T>
        ) : null}
        {history?.map((entry) => {
          const Icon =
            entry.action === 'payment' ? IconCheck : entry.action === 'edited' ? IconPencil : entry.fromReading ? IconCamera : IconBill
          return (
            <View key={entry.id} style={{ flexDirection: 'row', gap: 10 }}>
              <View style={styles.icon}>
                <Icon size={13} stroke={colors.accentInk} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.entryTop}>
                  <T size={14} weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
                    {entry.action === 'read' ? 'SiteVerify' : entry.by.name}
                    <T size={14} weight={600} color={colors.inkMuted}>
                      {` · ${entry.action === 'read' ? 'Automatic' : ROLE_LABEL[entry.by.role]}`}
                    </T>
                  </T>
                  <T size={12} color={colors.inkFaint}>
                    {formatDateTime(entry.at)}
                  </T>
                </View>
                <T size={13} color={colors.inkMuted} style={{ marginTop: 1 }}>
                  {summary(entry, history.some((e) => e.action === 'read'))}
                </T>
                {entry.action !== 'payment' && entry.changes.length > 0 ? (
                  <View style={{ marginTop: 8, gap: 6 }}>
                    {entry.changes.map((change, i) => (
                      <ChangeLine key={i} change={change} />
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          )
        })}
      </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 12, gap: 14 },
  toggle: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.infoBg, alignItems: 'center', justifyContent: 'center' },
  entryTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  change: {
    borderRadius: 10,
    backgroundColor: surface(0.6),
    ...ring(1, edge(1)),
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  struck: { textDecorationLine: 'line-through' },
})
