import { Redirect, router, useLocalSearchParams, usePathname } from 'expo-router'
import { useRef, useState } from 'react'
import { KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { AuthImage } from '../../../../../components/AuthImage'
import { BillHistory } from '../../../../../components/BillHistory'
import { PayingCard } from '../../../../../components/PayingCard'
import { PaymentCard } from '../../../../../components/PaymentCard'
import {
  AmountsCard,
  BillTypeSwitch,
  DateField,
  ItemsEditor,
  MarkedLabel,
  NumberField,
  ReadMark,
  SectionLabel,
} from '../../../../../components/BillParts'
import { StatusBadge } from '../../../../../components/bills'
import { ActionBar, Frost, FrostBackdrop, FrostScope } from '../../../../../components/Frost'
import { SCREEN_HEADER_HEIGHT, ScreenHeader } from '../../../../../components/headers'
import { IconAlertTriangle, IconCamera, IconCheck, IconClipboardCheck, IconCloud } from '../../../../../components/icons'
import { PhotoViewer } from '../../../../../components/PhotoViewer'
import { PageBackground, Screen } from '../../../../../components/Screen'
import { T } from '../../../../../components/T'
import { Card, Field, Notice, PAGE_TABS_HEIGHT, PageTabs, PrimaryButton, SecondaryButton, Tap, type TabOption } from '../../../../../components/ui'
import { api, ApiError, useApiGet, useRefetchWhile } from '../../../../../lib/api'
import {
  AMOUNT_FIELDS,
  amountsFromDelivery,
  billPages,
  editedFields,
  emptyAmounts,
  emptyRow,
  itemsPayload,
  missingItemDetails,
  rowFromItem,
  sameValue,
  totalQuantity,
  type Amounts,
  type ItemRow,
  type Mark,
} from '../../../../../lib/bill'
import { formatDateTime, formatQty } from '../../../../../lib/format'
import { alpha, colors, edge, fonts, glassStrong, line, radii, ring, surface } from '../../../../../lib/theme'
import type { BillHistoryEntry, BillType, Delivery, Project } from '../../../../../lib/types'

type Tab = 'bill' | 'payment'

// Same as the web app's bill review (frontend/src/screens/accountant/ReviewDelivery.tsx). Back and
// save return to wherever the bill was opened from (Home, the Review queue, Alerts or the gallery;
// for an admin, the Bills list).
export default function ReviewDelivery() {
  const { projectId = '', deliveryId = '', tab: openOn } = useLocalSearchParams<{ projectId: string; deliveryId: string; tab?: string }>()
  const isAdmin = usePathname().startsWith('/admin')
  const projectQuery = useApiGet<{ project: Project }>(`/api/projects/${projectId}`)
  const deliveryQuery = useApiGet<{ delivery: Delivery }>(`/api/deliveries/${deliveryId}`)
  const historyQuery = useApiGet<{ changes: BillHistoryEntry[] }>(`/api/deliveries/${deliveryId}/changes`)

  const [vendor, setVendor] = useState('')
  const [billType, setBillType] = useState<BillType>('goods')
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [billDate, setBillDate] = useState('')
  const [orderedQty, setOrderedQty] = useState('')
  const [poNumber, setPoNumber] = useState('')
  const [rows, setRows] = useState<ItemRow[]>([emptyRow()])
  const [amounts, setAmounts] = useState<Amounts>(emptyAmounts)
  const [note, setNote] = useState('')
  const [noteFocused, setNoteFocused] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [viewerOpen, setViewerOpen] = useState(false)
  const [savingToDrive, setSavingToDrive] = useState(false)
  const [driveError, setDriveError] = useState<string | null>(null)
  const [barHeight, setBarHeight] = useState(0)
  // The bill and its payment are two tabs, so the payment form isn't more scrolling under the bill.
  // Opened from the Payments queue: straight onto the Payment tab.
  const [tab, setTab] = useState<Tab>(openOn === 'payment' ? 'payment' : 'bill')
  const scroll = useRef<ScrollView>(null)

  const delivery = deliveryQuery.data?.delivery
  const project = projectQuery.data?.project
  const back = () =>
    router.canGoBack() ? router.back() : router.replace(isAdmin ? '/admin/deliveries' : `/accountant/projects/${projectId}/gallery`)

  // A bill sent without signal is read after it arrives: look again until its details are there.
  const waiting = delivery?.readingState === 'waiting'
  useRefetchWhile(waiting, () => {
    deliveryQuery.refetch()
    historyQuery.refetch()
  })

  // Fill the form when a bill loads, and again once it has been read, but not on other refreshes
  // (after "Save to Drive", say): what's typed here stays.
  const formText = JSON.stringify([vendor, billType, invoiceNumber, billDate, orderedQty, poNumber, itemsPayload(rows), amounts, note])
  const [filled, setFilled] = useState<{ id: number; waiting: boolean; text: string | null; readMeanwhile: boolean } | null>(null)
  if (delivery && (filled?.id !== delivery.id || filled.waiting !== waiting)) {
    // `text` is taken on the render after a fill, when the form shows it.
    if (filled?.id !== delivery.id || filled.text === null || filled.text === formText) fill(delivery)
    else setFilled({ ...filled, waiting, readMeanwhile: delivery.readingState === 'done' })
  } else if (filled && filled.text === null) {
    setFilled({ ...filled, text: formText })
  }

  function fill(delivery: Delivery) {
    setFilled({ id: delivery.id, waiting: delivery.readingState === 'waiting', text: null, readMeanwhile: false })
    setVendor(delivery.vendor)
    setBillType(delivery.billType ?? 'goods')
    setInvoiceNumber(delivery.invoiceNumber ?? '')
    setBillDate(delivery.billDate ?? '')
    setOrderedQty(delivery.ordered != null ? String(delivery.ordered) : '')
    setPoNumber(delivery.poNumber ?? '')
    setRows(delivery.items.length > 0 ? delivery.items.map((item, i) => ({
      ...rowFromItem(item),
      mark: delivery.unsureFields?.includes(`items.${i + 1}`) ? ('check' as const) : undefined,
    })) : [emptyRow()])
    setAmounts(amountsFromDelivery(delivery))
    setNote(delivery.note ?? '')
  }

  if (projectQuery.error || deliveryQuery.error) return <Redirect href={isAdmin ? '/admin' : '/accountant'} />
  if (!delivery || !project) {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <T size={15} lh={20 / 14} color={colors.inkMuted}>
            Loading…
          </T>
        </View>
        <ScreenHeader title="Review bill" onBack={back} />
      </Screen>
    )
  }

  // EDITED marks: a value changed on this screen (from what's saved), or by an earlier save
  // (supervisor's changes from the photo reading, the office's edits) as the history records.
  // CHECK marks: still as the photo reading left it, and it wasn't sure.
  const earlier = editedFields(historyQuery.data?.changes ?? [])
  const unsure = new Set(delivery.unsureFields)
  function markFor(field: string, value: string, saved: string): Mark | undefined {
    if (!sameValue(value, saved) || earlier.has(field)) return 'edited'
    return unsure.has(field) ? 'check' : undefined
  }
  const savedAmounts = amountsFromDelivery(delivery)
  const amountMarks = Object.fromEntries(AMOUNT_FIELDS.map(({ key }) => [key, markFor(key, amounts[key], savedAmounts[key])]))

  // What was delivered is the items' quantities added up.
  const deliveredTotal = totalQuantity(rows)
  const ordered = Number(orderedQty) || 0
  const delivered = deliveredTotal ?? 0
  const diff = Math.round((ordered - delivered) * 1000) / 1000
  const hasDiscrepancy = diff !== 0

  const missingFields: string[] = []
  if (!vendor.trim()) missingFields.push('vendor')
  missingFields.push(...missingItemDetails(rows, billType))

  // Workers belong to a service bill only: going back to a goods bill clears them.
  function chooseBillType(type: BillType) {
    setBillType(type)
    if (type === 'goods') setRows((current) => current.map((row) => (row.workers ? { ...row, workers: '' } : row)))
  }
  if (!orderedQty.trim()) missingFields.push('ordered quantity')
  if (!poNumber.trim()) missingFields.push('PO number')

  async function saveToDrive() {
    setSavingToDrive(true)
    setDriveError(null)
    try {
      await api.post(`/api/deliveries/${deliveryId}/save-to-drive`)
      deliveryQuery.refetch()
    } catch (err) {
      setDriveError(err instanceof ApiError ? err.message : 'Could not save to Drive')
    } finally {
      setSavingToDrive(false)
    }
  }

  async function save(status: 'MATCHED' | 'REVIEW') {
    if (status === 'MATCHED' && missingFields.length > 0) {
      setShowErrors(true)
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      await api.patch(`/api/deliveries/${deliveryId}`, {
        vendor,
        billType,
        items: itemsPayload(rows),
        ordered: orderedQty === '' ? null : Number(orderedQty),
        poNumber,
        invoiceNumber,
        billDate,
        ...amounts,
        note,
        status,
      })
      back()
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Could not save. Check your connection and try again.')
      setSaving(false)
    }
  }

  // Until the PO's ordered quantity is entered there's nothing to compare against.
  const comparable = orderedQty.trim() !== '' && deliveredTotal !== null
  const tone = !comparable
    ? { text: colors.inkMuted, bg: surface(0.8) }
    : hasDiscrepancy
      ? { text: colors.warningText, bg: colors.warningBg }
      : { text: colors.successText, bg: colors.successBg }

  function showTab(next: Tab) {
    setTab(next)
    scroll.current?.scrollTo({ y: 0, animated: false })
  }
  const tabs: TabOption<Tab>[] = [
    { key: 'bill', label: 'Bill' },
    // A green dot once it's in the payment sheet.
    { key: 'payment', label: 'Payment', dot: delivery.payment ? colors.successText : undefined },
  ]

  return (
    <Screen>
      <FrostScope>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <FrostBackdrop style={{ flex: 1 }}>
            <PageBackground />
            <ScrollView
              ref={scroll}
              contentContainerStyle={{
                paddingTop: SCREEN_HEADER_HEIGHT + 8 + PAGE_TABS_HEIGHT + 8,
                paddingHorizontal: 20,
                paddingBottom: 16 + (tab === 'bill' ? barHeight : 0),
              }}
              keyboardShouldPersistTaps="handled"
            >
              {/* Both stay mounted (hidden, not removed), so nothing typed is lost on switching. */}
              <View style={{ gap: 16, display: tab === 'payment' ? 'flex' : 'none' }}>
                <PayingCard
                  delivery={delivery}
                  onSaved={() => {
                    deliveryQuery.refetch()
                    historyQuery.refetch()
                  }}
                />
                <PaymentCard
                  delivery={delivery}
                  onApproved={() => {
                    deliveryQuery.refetch()
                    historyQuery.refetch()
                  }}
                  onCancel={() => showTab('bill')}
                />
              </View>

              <View style={{ gap: 16, display: tab === 'bill' ? 'flex' : 'none' }}>
                {delivery.photoUnclear ? (
                  <Notice tone="warning">
                    {"The supervisor couldn't get a clear photo of this bill. Check it closely, or flag it and ask for a new one."}
                  </Notice>
                ) : null}
                {waiting ? (
                  <Notice tone="info">{"This bill's photo is being read. The details fill in by themselves in a moment."}</Notice>
                ) : null}
                {delivery.readingState === 'failed' && delivery.status === 'PENDING' && !delivery.photoUnclear ? (
                  <Notice tone="warning">{"The photo couldn't be read automatically. Type in the details from the photo."}</Notice>
                ) : null}
                {filled?.readMeanwhile ? (
                  <View style={{ gap: 10 }}>
                    <Notice tone="info">The photo has been read meanwhile. What you typed was kept.</Notice>
                    <SecondaryButton onPress={() => fill(delivery)} style={{ paddingVertical: 12 }}>
                      <T size={14} weight={600}>
                        Use what the photo says
                      </T>
                    </SecondaryButton>
                  </View>
                ) : null}
                <Card style={{ padding: 6 }}>
                  <Tap onPress={() => delivery.photoUrl && setViewerOpen(true)} accessibilityLabel="View bill photo" style={styles.photo}>
                    {delivery.photoUrl ? (
                      // The photo is the backdrop the frosted "Tap to enlarge" pill blurs.
                      <FrostScope>
                        <FrostBackdrop style={StyleSheet.absoluteFill}>
                          <AuthImage src={delivery.photoUrl} />
                        </FrostBackdrop>
                        <View style={styles.enlarge}>
                          <Frost blur={8} tint="rgba(0, 0, 0, 0.45)" style={{ borderRadius: 999 }} />
                          <T size={13} weight={600} color={colors.white}>
                            {billPages(delivery).length > 1 ? `${billPages(delivery).length} pages · tap to see them` : 'Tap to enlarge'}
                          </T>
                        </View>
                      </FrostScope>
                    ) : (
                      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                        <IconCamera size={32} stroke="#8D9A9E" />
                      </View>
                    )}
                  </Tap>
                  <View style={styles.photoMeta}>
                    <T size={12.5} color={colors.inkMuted} numberOfLines={1} style={{ flexShrink: 1 }}>
                      {delivery.uploadedBy ? `${delivery.uploadedBy} · ` : ''}
                      {formatDateTime(delivery.uploadedAt)}
                    </T>
                    {delivery.photoUrl ? (
                      delivery.driveFileId ? (
                        <Tap
                          onPress={() => delivery.driveWebViewLink && void Linking.openURL(delivery.driveWebViewLink)}
                          style={[styles.chip, { backgroundColor: colors.successBg }]}
                        >
                          <IconCheck size={13} stroke={colors.successText} strokeWidth={2.5} />
                          <T size={13} weight={600} color={colors.successText}>
                            In Drive ↗
                          </T>
                        </Tap>
                      ) : (
                        <Tap onPress={() => void saveToDrive()} disabled={savingToDrive} style={[styles.chip, { backgroundColor: colors.infoBg }, savingToDrive && { opacity: 0.6 }]}>
                          <IconCloud size={13} stroke={colors.accentInk} />
                          <T size={13} weight={600} color={colors.accentInk}>
                            {savingToDrive ? 'Saving…' : 'Save to Drive'}
                          </T>
                        </Tap>
                      )
                    ) : null}
                  </View>
                  {driveError ? (
                    <T size={13} weight={600} color={colors.warningText} style={{ paddingHorizontal: 10, paddingBottom: 6 }}>
                      {driveError}
                    </T>
                  ) : null}
                </Card>

                <Card style={{ padding: 16 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={[styles.toneIcon, { backgroundColor: tone.bg }]}>
                      {!comparable ? (
                        <IconClipboardCheck size={14} stroke={tone.text} />
                      ) : hasDiscrepancy ? (
                        <IconAlertTriangle size={14} stroke={tone.text} strokeWidth={2.5} />
                      ) : (
                        <IconCheck size={14} stroke={tone.text} strokeWidth={2.6} />
                      )}
                    </View>
                    <T size={15} weight={600} color={tone.text}>
                      {!comparable ? 'Enter both quantities to compare' : hasDiscrepancy ? 'Quantity mismatch' : 'Quantities match'}
                    </T>
                  </View>
                  <View style={styles.compare}>
                    {[
                      { label: 'Ordered', value: orderedQty.trim() ? String(ordered) : '—', color: colors.ink },
                      { label: billType === 'service' ? 'Billed' : 'Delivered', value: deliveredTotal !== null ? formatQty(delivered) : '—', color: colors.ink },
                      {
                        label: !comparable ? 'Difference' : diff > 0 ? 'Short by' : diff < 0 ? 'Extra' : 'Difference',
                        value: comparable ? String(Math.abs(diff)) : '—',
                        color: tone.text,
                      },
                    ].map((cell, i) => (
                      <View key={cell.label + i} style={[styles.compareCell, i > 0 && styles.compareDivider]}>
                        <T size={12} color={i === 2 ? tone.text : colors.inkMuted} style={{ textAlign: 'center' }}>
                          {cell.label}
                        </T>
                        <T size={26} weight={700} lh={1.15} color={cell.color} style={{ marginTop: 2, textAlign: 'center', fontVariant: ['tabular-nums'] }}>
                          {cell.value}
                        </T>
                      </View>
                    ))}
                  </View>
                </Card>

                <BillTypeSwitch value={billType} onChange={chooseBillType} mark={markFor('billType', billType, delivery.billType ?? 'goods')} />

                <View>
                  <SectionLabel title="Bill" />
                  <View style={{ gap: 14 }}>
                    <Field
                      label={<MarkedLabel label="Vendor" mark={markFor('vendor', vendor, delivery.vendor)} />}
                      invalid={showErrors && !vendor.trim()}
                      value={vendor}
                      onChangeText={setVendor}
                    />
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <Field
                        style={{ flex: 1 }}
                        label={<MarkedLabel label="Bill no." mark={markFor('invoiceNumber', invoiceNumber, delivery.invoiceNumber ?? '')} />}
                        value={invoiceNumber}
                        onChangeText={setInvoiceNumber}
                      />
                      <DateField
                        style={{ flex: 1 }}
                        label={<MarkedLabel label="Bill date" mark={markFor('billDate', billDate, delivery.billDate ?? '')} />}
                        value={billDate}
                        onChange={setBillDate}
                      />
                    </View>
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <Field
                        style={{ flex: 1 }}
                        label={<MarkedLabel label="PO number" mark={markFor('poNumber', poNumber, delivery.poNumber ?? '')} />}
                        invalid={showErrors && !poNumber.trim()}
                        value={poNumber}
                        onChangeText={setPoNumber}
                      />
                      <NumberField
                        style={{ flex: 1 }}
                        label={
                          <MarkedLabel
                            label="Ordered qty"
                            mark={markFor('ordered', orderedQty, delivery.ordered != null ? String(delivery.ordered) : '')}
                          />
                        }
                        invalid={showErrors && !orderedQty.trim()}
                        value={orderedQty}
                        onChange={setOrderedQty}
                      />
                    </View>
                  </View>
                </View>

                <ItemsEditor
                  rows={rows}
                  onChange={setRows}
                  showErrors={showErrors}
                  flagged={delivery.quantityLowConfidence}
                  editedFields={earlier}
                  billType={billType}
                />

                <AmountsCard rows={rows} amounts={amounts} marks={amountMarks} onChange={(key, value) => setAmounts((before) => ({ ...before, [key]: value }))} />

                {/* The 6.4 px under it is the space a browser leaves under a textarea. */}
                <View style={{ marginBottom: 6.4 }}>
                  <View style={styles.noteLabel}>
                    <T size={13} weight={600} color={colors.label}>
                      Note (optional)
                    </T>
                    <ReadMark mark={markFor('note', note, delivery.note ?? '')} />
                  </View>
                  {/* Outline on a wrapper: changing it on the TextInput itself makes Android drop its padding. */}
                  <View style={[glassStrong, styles.noteFrame, noteFocused && styles.noteFocused]}>
                    <TextInput
                      multiline
                      numberOfLines={2}
                      placeholder="e.g. Short by 10 bags — vendor to send the remainder"
                      placeholderTextColor={colors.inkFaint}
                      value={note}
                      onChangeText={setNote}
                      onFocus={() => setNoteFocused(true)}
                      onBlur={() => setNoteFocused(false)}
                      underlineColorAndroid="transparent"
                      style={styles.note}
                    />
                  </View>
                </View>

                <BillHistory history={historyQuery.data?.changes} />
              </View>
            </ScrollView>
          </FrostBackdrop>

          {tab === 'bill' ? (
            <ActionBar onHeight={setBarHeight}>
              {showErrors && missingFields.length > 0 ? (
                <T size={13} weight={600} color={colors.warningText} style={{ textAlign: 'center', paddingTop: 4 }}>
                  Fill in {missingFields.join(', ')} before confirming a match.
                </T>
              ) : null}
              {saveError ? (
                <T size={13} weight={600} color={colors.warningText} style={{ textAlign: 'center', paddingTop: 4 }}>
                  {saveError}
                </T>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <SecondaryButton onPress={() => void save('REVIEW')} disabled={saving} style={{ flex: 1, paddingVertical: 14 }}>
                  <IconAlertTriangle size={15} stroke={colors.warningText} strokeWidth={2.4} />
                  <T size={14.5} weight={600} color={colors.warningText}>
                    {delivery.status === 'REVIEW' ? 'Keep flagged' : 'Flag'}
                  </T>
                </SecondaryButton>
                <PrimaryButton onPress={() => void save('MATCHED')} disabled={saving} style={{ flex: 1.4, paddingVertical: 14 }}>
                  <IconCheck size={16} stroke={colors.white} strokeWidth={2.6} />
                  <T size={15} weight={600} color={colors.white}>
                    {delivery.status === 'MATCHED' ? 'Save as matched' : 'Confirm match'}
                  </T>
                </PrimaryButton>
              </View>
            </ActionBar>
          ) : null}
        </KeyboardAvoidingView>

        <ScreenHeader
          title="Review bill"
          subtitle={`${project.code} · ${project.name}`}
          action={<StatusBadge status={delivery.status} />}
          onBack={back}
        >
          <PageTabs tabs={tabs} value={tab} onChange={showTab} />
        </ScreenHeader>
      </FrostScope>
      {viewerOpen ? <PhotoViewer src={billPages(delivery)} onClose={() => setViewerOpen(false)} /> : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 14, backgroundColor: colors.cameraBg, overflow: 'hidden' },
  enlarge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    borderRadius: 999,
    ...ring(1, 'rgba(255,255,255,0.3)'),
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  photoMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 10, paddingTop: 10, paddingBottom: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 0 },
  toneIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  compare: {
    flexDirection: 'row',
    marginTop: 14,
    borderRadius: 14,
    backgroundColor: surface(0.6),
    ...ring(1, edge(1)),
  },
  compareCell: { flex: 1, paddingVertical: 10 },
  compareDivider: { borderLeftWidth: 1, borderLeftColor: line(0.06) },
  noteLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6, marginLeft: 12 },
  note: {
    backgroundColor: 'transparent',
    paddingHorizontal: 16,
    paddingVertical: 12,
    // Two rows of 13.5 px text, as the web's rows={2} textarea.
    minHeight: 2 * 20.25 + 24,
    lineHeight: 20.25,
    textAlignVertical: 'top',
    fontFamily: fonts[400],
    fontSize: 14.5,
    color: colors.ink,
  },
  noteFrame: { borderRadius: 16 },
  noteFocused: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: alpha(colors.accentInk, 0.5) },
})
