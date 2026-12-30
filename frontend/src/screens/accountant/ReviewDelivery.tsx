import { useState } from 'react'
import { Navigate, useLocation, useParams } from 'react-router-dom'
import { AuthImage } from '../../components/AuthImage'
import { BillPhotoPanel } from '../../components/BillPhotoPanel'
import { BillHistory } from '../../components/BillHistory'
import { PayingCard } from '../../components/PayingCard'
import { PaymentCard } from '../../components/PaymentCard'
import {
  AmountsCard,
  BillTypeSwitch,
  ItemsEditor,
  MarkedLabel,
  NumbersOnly,
  ReadMark,
  SectionLabel,
} from '../../components/BillParts'
import { PhotoViewer } from '../../components/PhotoViewer'
import { ScreenHeader } from '../../components/ScreenHeader'
import { StatusBadge } from '../../components/StatusBadge'
import { Notice, Card, Field, PageTabs, btnPrimary, btnSecondary, type TabOption } from '../../components/ui'
import { IconAlertTriangle, IconCamera, IconCheck, IconClipboardCheck, IconCloud } from '../../components/icons'
import { api, ApiError, useApiGet, useRefetchWhile } from '../../lib/api'
import {
  AMOUNT_FIELDS,
  amountsFromDelivery,
  billPages,
  editedFields,
  emptyAmounts,
  emptyRow,
  itemsPayload,
  missingItemDetails,
  numberOnly,
  rowFromItem,
  sameValue,
  totalQuantity,
  type Amounts,
  type ItemRow,
  type Mark,
} from '../../lib/bill'
import { formatDateTime } from '../../lib/format'
import { useGoBack } from '../../lib/goBack'
import { useLayout } from '../../lib/layout'
import { useSession } from '../../lib/session'
import type { BillHistoryEntry, BillType, Delivery, Project } from '../../lib/types'

type Tab = 'bill' | 'payment'

export function ReviewDelivery() {
  const { projectId = '', deliveryId = '' } = useParams()
  const location = useLocation()
  // The office opens bills from its lists; an admin from the list of every bill.
  const isAdmin = location.pathname.startsWith('/admin')
  // Lists that open a bill (Home, Review queue) pass where they are so back/save returns there.
  const backTo =
    (location.state as { from?: string } | null)?.from ??
    (isAdmin ? '/admin/deliveries' : `/accountant/projects/${projectId}/gallery`)
  const { data: projectData, error: projectError } = useApiGet<{ project: Project }>(
    `/api/projects/${projectId}`,
  )
  const {
    data: deliveryData,
    error: deliveryError,
    refetch: refetchDelivery,
  } = useApiGet<{ delivery: Delivery }>(`/api/deliveries/${deliveryId}`)
  const { data: historyData, refetch: refetchHistory } = useApiGet<{ changes: BillHistoryEntry[] }>(
    `/api/deliveries/${deliveryId}/changes`,
  )
  // After saving, back to wherever the bill was opened from (not a new copy of that screen).
  const goBack = useGoBack(backTo)

  const [vendor, setVendor] = useState('')
  const [billType, setBillType] = useState<BillType>('goods')
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [billDate, setBillDate] = useState('')
  const [orderedQty, setOrderedQty] = useState('')
  const [orderedRejected, setOrderedRejected] = useState(false)
  const [poNumber, setPoNumber] = useState('')
  const [rows, setRows] = useState<ItemRow[]>([emptyRow()])
  const [amounts, setAmounts] = useState<Amounts>(emptyAmounts)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  // The full-screen viewer, open on this page (null: closed).
  const [viewerPage, setViewerPage] = useState<number | null>(null)
  const { user } = useSession()
  const desktop = useLayout(user?.role) === 'desktop'
  const [savingToDrive, setSavingToDrive] = useState(false)
  const [driveError, setDriveError] = useState<string | null>(null)
  // The bill and its payment are two tabs, so the payment form isn't more scrolling under the bill.
  // Opened from the Payments queue: straight onto the Payment tab.
  const [tab, setTab] = useState<Tab>((location.state as { tab?: Tab } | null)?.tab === 'payment' ? 'payment' : 'bill')

  const delivery = deliveryData?.delivery
  const project = projectData?.project

  // A bill sent without signal is read after it arrives: look again until its details are there.
  const waiting = delivery?.readingState === 'waiting'
  useRefetchWhile(waiting, () => {
    refetchDelivery()
    refetchHistory()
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

  if (projectError || deliveryError) return <Navigate to={isAdmin ? '/admin' : '/accountant'} replace />
  if (!delivery || !project) {
    return (
      <div className="flex flex-col flex-grow text-ink">
        <ScreenHeader backTo={backTo} title="Review bill" />
        <div className="flex-grow flex items-center justify-center text-[15px] text-ink-muted">Loading…</div>
      </div>
    )
  }

  // EDITED marks: a value changed on this screen (from what's saved), or by an earlier save
  // (supervisor's changes from the photo reading, the office's edits) as the history records.
  // CHECK marks: still as the photo reading left it, and it wasn't sure.
  const earlier = editedFields(historyData?.changes ?? [])
  const unsure = new Set(delivery.unsureFields)
  function markFor(field: string, value: string, saved: string): Mark | undefined {
    if (!sameValue(value, saved) || earlier.has(field)) return 'edited'
    return unsure.has(field) ? 'check' : undefined
  }
  const savedAmounts = amountsFromDelivery(delivery)
  const amountMarks = Object.fromEntries(
    AMOUNT_FIELDS.map(({ key }) => [key, markFor(key, amounts[key], savedAmounts[key])]),
  )

  // What was delivered is the items' quantities added up.
  const deliveredTotal = totalQuantity(rows)
  const ordered = Number(orderedQty) || 0
  const delivered = deliveredTotal ?? 0
  const diff = Math.round((ordered - delivered) * 1000) / 1000
  const hasDiscrepancy = diff !== 0

  const missingFields: string[] = []
  if (!vendor.trim()) missingFields.push('vendor')
  missingFields.push(...missingItemDetails(rows, billType))
  if (!orderedQty.trim()) missingFields.push('ordered quantity')
  if (!poNumber.trim()) missingFields.push('PO number')

  // Workers belong to a service bill only: going back to a goods bill clears them.
  function chooseBillType(type: BillType) {
    setBillType(type)
    if (type === 'goods') setRows((current) => current.map((row) => (row.workers ? { ...row, workers: '' } : row)))
  }

  async function saveToDrive() {
    setSavingToDrive(true)
    setDriveError(null)
    try {
      await api.post(`/api/deliveries/${deliveryId}/save-to-drive`)
      refetchDelivery()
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
      goBack()
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Could not save. Check your connection and try again.')
      setSaving(false)
    }
  }

  function showTab(next: Tab) {
    setTab(next)
    window.scrollTo({ top: 0 })
  }
  const tabs: TabOption<Tab>[] = [
    { key: 'bill', label: 'Bill' },
    // A green dot once it's in the payment sheet.
    { key: 'payment', label: 'Payment', dot: delivery.payment ? 'bg-success-text' : undefined },
  ]

  // Until the PO's ordered quantity is entered there's nothing to compare against.
  const comparable = orderedQty.trim() !== '' && deliveredTotal !== null
  const tone = !comparable
    ? { text: 'text-ink-muted', bg: 'bg-card/80', stroke: 'var(--color-ink-muted)' }
    : hasDiscrepancy
      ? { text: 'text-warning-text', bg: 'bg-warning-bg', stroke: 'var(--color-warning-text)' }
      : { text: 'text-success-text', bg: 'bg-success-bg', stroke: 'var(--color-success-text)' }

  // Under the photo: who sent it, when, and Drive.
  const photoFooter = (
    <>
    <div className="flex items-center justify-between gap-2 px-2.5 pt-2.5 pb-1.5">
      <div className="text-[12.5px] text-ink-muted min-w-0 truncate">
        {delivery.uploadedBy ? `${delivery.uploadedBy} · ` : ''}
        {formatDateTime(delivery.uploadedAt)}
      </div>
      {delivery.photoUrl &&
        (delivery.driveFileId ? (
          <a
            href={delivery.driveWebViewLink ?? undefined}
            target="_blank"
            rel="noreferrer"
            className="flex-shrink-0 flex items-center gap-1 text-[13px] font-semibold text-success-text bg-success-bg rounded-full px-2.5 py-1"
          >
            <IconCheck size={13} stroke="var(--color-success-text)" strokeWidth={2.5} />
            In Drive ↗
          </a>
        ) : (
          <button
            type="button"
            onClick={saveToDrive}
            disabled={savingToDrive}
            className="flex-shrink-0 flex items-center gap-1 text-[13px] font-semibold text-accent-ink bg-info-bg rounded-full px-2.5 py-1 disabled:opacity-60"
          >
            <IconCloud size={13} stroke="var(--color-accent-ink)" />
            {savingToDrive ? 'Saving…' : 'Save to Drive'}
          </button>
        ))}
    </div>
    {driveError && <div className="text-[13px] font-semibold text-warning-text px-2.5 pb-1.5">{driveError}</div>}
    </>
  )

  return (
    <div className="flex flex-col flex-grow text-ink">
      <ScreenHeader
        backTo={backTo}
        title="Review bill"
        subtitle={`${project.code} · ${project.name}`}
        action={<StatusBadge status={delivery.status} />}
      >
        <PageTabs tabs={tabs} value={tab} onChange={showTab} />
      </ScreenHeader>

      <div className="flex-grow px-5 pt-2 pb-4 flex flex-col gap-4 desk:grid desk:grid-cols-2 desk:items-start desk:content-start" hidden={tab !== 'payment'}>
        <PayingCard
          delivery={delivery}
          onSaved={() => {
            refetchDelivery()
            refetchHistory()
          }}
        />
        <PaymentCard
          delivery={delivery}
          onApproved={() => {
            refetchDelivery()
            refetchHistory()
          }}
          onCancel={() => showTab('bill')}
        />
      </div>

      {/* Desktop view: the photo stays on the left while the details are checked on the right. */}
      <div
        className="flex-grow px-5 pt-2 pb-4 flex flex-col gap-4 desk:grid desk:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] desk:gap-5 desk:items-start"
        hidden={tab !== 'bill'}
      >
        <div className="contents desk:block desk:sticky desk:top-[140px]">
        {delivery.photoUnclear && (
          <Notice tone="warning" className="desk:mb-3">
            The supervisor couldn&apos;t get a clear photo of this bill. Check it closely, or flag it and ask for a new one.
          </Notice>
        )}
        {waiting && (
          <Notice tone="info" className="desk:mb-3">
            This bill&apos;s photo is being read. The details fill in by themselves in a moment.
          </Notice>
        )}
        {delivery.readingState === 'failed' && delivery.status === 'PENDING' && !delivery.photoUnclear && (
          <Notice tone="warning" className="desk:mb-3">
            The photo couldn&apos;t be read automatically. Type in the details from the photo.
          </Notice>
        )}
        {filled?.readMeanwhile && (
          <Notice tone="info" className="desk:mb-3">
            The photo has been read meanwhile. What you typed was kept.
            <button type="button" onClick={() => fill(delivery)} className={`${btnSecondary} mt-3 px-4 py-2 text-[14px]`}>
              Use what the photo says
            </button>
          </Notice>
        )}
        {desktop && delivery.photoUrl ? (
          <BillPhotoPanel pages={billPages(delivery)} onFullScreen={setViewerPage} footer={photoFooter} />
        ) : (
        <Card className="p-1.5">
          <button
            type="button"
            onClick={() => delivery.photoUrl && setViewerPage(0)}
            aria-label="View bill photo"
            className="relative block w-full aspect-[4/3] desk:aspect-[3/4] desk:max-h-[calc(100vh-240px)] rounded-[14px] bg-camera-bg overflow-hidden"
          >
            {delivery.photoUrl ? (
              <AuthImage
                src={delivery.photoUrl}
                className="w-full h-full object-cover"
                failed={
                  <span className="absolute inset-0 flex items-center justify-center px-6 text-center text-white/70 text-[14px]">
                    The photo is not loading. Trying again…
                  </span>
                }
              />
            ) : (
              <span className="absolute inset-0 flex items-center justify-center">
                <IconCamera size={32} stroke="#8D9A9E" />
              </span>
            )}
            {delivery.photoUrl && (
              <span className="absolute bottom-2.5 right-2.5 rounded-full bg-black/45 ring-1 ring-white/30 backdrop-blur text-white text-[13px] font-semibold px-3 py-1.5">
                {billPages(delivery).length > 1 ? `${billPages(delivery).length} pages · tap to see them` : 'Tap to enlarge'}
              </span>
            )}
          </button>
          {photoFooter}
        </Card>
        )}
        </div>

        <div className="contents desk:flex desk:flex-col desk:gap-4">

        <Card className="p-4">
          <div className="flex items-center gap-2">
            <span className={`w-7 h-7 rounded-full flex items-center justify-center ${tone.bg}`}>
              {!comparable ? (
                <IconClipboardCheck size={14} stroke={tone.stroke} />
              ) : hasDiscrepancy ? (
                <IconAlertTriangle size={14} stroke={tone.stroke} strokeWidth={2.5} />
              ) : (
                <IconCheck size={14} stroke={tone.stroke} strokeWidth={2.6} />
              )}
            </span>
            <div className={`text-[15px] font-semibold ${tone.text}`}>
              {!comparable
                ? 'Enter both quantities to compare'
                : hasDiscrepancy
                  ? 'Quantity mismatch'
                  : 'Quantities match'}
            </div>
          </div>
          <div className="grid grid-cols-3 mt-3.5 rounded-[14px] bg-card/60 ring-1 ring-card divide-x divide-line/[0.06] text-center">
            <div className="py-2.5">
              <div className="text-[12px] text-ink-muted">Ordered</div>
              <div className="text-[26px] font-bold leading-[1.15] tabular-nums mt-0.5">{orderedQty.trim() ? ordered : '—'}</div>
            </div>
            <div className="py-2.5">
              <div className="text-[12px] text-ink-muted">{billType === 'service' ? 'Billed' : 'Delivered'}</div>
              <div className="text-[26px] font-bold leading-[1.15] tabular-nums mt-0.5">{deliveredTotal !== null ? delivered : '—'}</div>
            </div>
            <div className="py-2.5">
              <div className={`text-[12px] ${tone.text}`}>
                {!comparable ? 'Difference' : diff > 0 ? 'Short by' : diff < 0 ? 'Extra' : 'Difference'}
              </div>
              <div className={`text-[26px] font-bold leading-[1.15] tabular-nums mt-0.5 ${tone.text}`}>
                {comparable ? Math.abs(diff) : '—'}
              </div>
            </div>
          </div>
        </Card>

        <BillTypeSwitch value={billType} onChange={chooseBillType} mark={markFor('billType', billType, delivery.billType ?? 'goods')} />

        <div>
          <SectionLabel title="Bill" />
          <div className="flex flex-col gap-3.5">
            <Field
              id="vendor"
              label={<MarkedLabel label="Vendor" mark={markFor('vendor', vendor, delivery.vendor)} />}
              invalid={showErrors && !vendor.trim()}
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-3">
              <Field
                id="invoice-number"
                label={<MarkedLabel label="Bill no." mark={markFor('invoiceNumber', invoiceNumber, delivery.invoiceNumber ?? '')} />}
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
              />
              <Field
                id="bill-date"
                label={<MarkedLabel label="Bill date" mark={markFor('billDate', billDate, delivery.billDate ?? '')} />}
                type="date"
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field
                id="po"
                label={<MarkedLabel label="PO number" mark={markFor('poNumber', poNumber, delivery.poNumber ?? '')} />}
                invalid={showErrors && !poNumber.trim()}
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
              />
              <Field
                id="ordered-qty"
                label={
                  <MarkedLabel
                    label="Ordered qty"
                    mark={markFor('ordered', orderedQty, delivery.ordered != null ? String(delivery.ordered) : '')}
                  />
                }
                inputMode="decimal"
                invalid={orderedRejected || (showErrors && !orderedQty.trim())}
                hint={orderedRejected && <NumbersOnly className="-ml-1" />}
                value={orderedQty}
                onChange={(e) => {
                  const typed = numberOnly(e.target.value)
                  setOrderedRejected(typed.rejected)
                  setOrderedQty(typed.value)
                }}
                onBlur={() => setOrderedRejected(false)}
              />
            </div>
          </div>
        </div>

        <ItemsEditor
          rows={rows}
          onChange={setRows}
          showErrors={showErrors}
          flagged={delivery.quantityLowConfidence}
          editedFields={earlier}
          billType={billType}
        />

        <AmountsCard
          rows={rows}
          amounts={amounts}
          marks={amountMarks}
          onChange={(key, value) => setAmounts((current) => ({ ...current, [key]: value }))}
        />

        <div>
          <label className="text-[13px] font-semibold text-label mb-1.5 ml-3 flex items-center gap-1.5" htmlFor="note">
            Note (optional)
            <ReadMark mark={markFor('note', note, delivery.note ?? '')} />
          </label>
          <textarea
            id="note"
            rows={2}
            placeholder="e.g. Short by 10 bags — vendor to send the remainder"
            className="w-full rounded-[16px] glass-strong px-4 py-3 text-[14.5px] text-ink placeholder:text-ink-faint resize-none outline-solid outline-0 outline-transparent focus:outline-2 focus:outline-accent/40"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <BillHistory history={historyData?.changes} />
        </div>
      </div>

      <div className="sticky bottom-0 z-10 px-3 pb-[calc(0.75rem+var(--safe-bottom))] pt-2" hidden={tab !== 'bill'}>
        <div className="glass-strong rounded-[24px] p-2.5 flex flex-col gap-2">
          {showErrors && missingFields.length > 0 && (
            <div className="text-[13px] font-semibold text-warning-text text-center pt-1">
              Fill in {missingFields.join(', ')} before confirming a match.
            </div>
          )}
          {saveError && <div className="text-[13px] font-semibold text-warning-text text-center pt-1">{saveError}</div>}
          <div className="flex gap-2">
            <button
              onClick={() => save('REVIEW')}
              disabled={saving}
              className={`${btnSecondary} flex-1 py-3.5 text-[14.5px] text-warning-text`}
            >
              <IconAlertTriangle size={15} stroke="var(--color-warning-text)" strokeWidth={2.4} />
              {delivery.status === 'REVIEW' ? 'Keep flagged' : 'Flag'}
            </button>
            <button onClick={() => save('MATCHED')} disabled={saving} className={`${btnPrimary} flex-[1.4] py-3.5 text-[15px]`}>
              <IconCheck size={16} stroke="#FFFFFF" strokeWidth={2.6} />
              {delivery.status === 'MATCHED' ? 'Save as matched' : 'Confirm match'}
            </button>
          </div>
        </div>
      </div>

      {viewerPage !== null && <PhotoViewer src={billPages(delivery)} start={viewerPage} onClose={() => setViewerPage(null)} />}
    </div>
  )
}
