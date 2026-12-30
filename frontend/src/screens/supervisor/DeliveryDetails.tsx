import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { AmountsCard, BillTypeSwitch, ItemsEditor, MarkedLabel, SectionLabel } from '../../components/BillParts'
import { PhotoReview } from '../../components/PhotoReview'
import { PriorityPicker } from '../../components/PriorityPicker'
import { ReadDetails } from '../../components/ReadDetails'
import { ScreenHeader } from '../../components/ScreenHeader'
import { Field, Notice, btnPrimary, btnSecondary } from '../../components/ui'
import { IconCamera, IconClose, IconGallery } from '../../components/icons'
import { api } from '../../lib/api'
import {
  AMOUNT_FIELDS,
  detailLines,
  detailsNote,
  emptyAmounts,
  emptyRow,
  isEmptyRow,
  itemSummary,
  itemsPayload,
  rowFromItem,
  sameValue,
  totalQuantity,
  type AmountKey,
  type Amounts,
  type ItemRow,
  type Mark,
} from '../../lib/bill'
import { compressImage } from '../../lib/compressImage'
import { deleteDraft, loadDraft, saveDraft, type BillDraft, type BillFields } from '../../lib/drafts'
import {
  billForm,
  queueUpload,
  removeQueued,
  sendQueued,
  type QueuedUpload,
  type QueuedUploadDetails,
  type SendResult,
} from '../../lib/offlineQueue'
import { readBill, type ReadText } from '../../lib/readBill'
import { useSession } from '../../lib/session'
import type { BillType, PaymentPriority } from '../../lib/types'
import { useSideScroll } from '../../lib/useSideScroll'

const TEXT_FIELDS: ReadText[] = ['vendor', 'invoiceNumber', 'billDate', 'poNumber']
// Pages one bill can have (the server's MAX_BILL_PAGES).
const MAX_PAGES = 10
// On a slow connection the supervisor waits this long at most: the bill is already saved on the
// phone by then, and carries on sending by itself.
const LONGEST_WAIT_MS = 20_000
// Sent while the photo is still being read: the reading gets this long to finish (an unreadable
// photo can then still be retaken). After that the bill goes as it is and is read at the server.
const READING_WAIT_MS = 8_000
// How long after the last change the unfinished form is saved.
const SAVE_AFTER_MS = 400

/** The rows as text (without their read marks), to tell whether they changed since a reading. */
function rowsKey(rows: ItemRow[]) {
  return JSON.stringify(itemsPayload(rows))
}

interface FormState {
  file?: File
  /** Kept although the photo check found it hard to read. */
  unclear?: boolean
  fromProject?: boolean
  /** The bill's own id, given when its first photo is taken. */
  draftId?: string
}

/** Opens the form: as it was left, if this bill was started before (the app closed, or the
 *  supervisor went away), else empty with the photo just taken. */
export function DeliveryDetails() {
  const { projectId = '' } = useParams()
  const { file, unclear = false, fromProject = false, draftId } = (useLocation().state as FormState | null) ?? {}
  const [newId] = useState(() => crypto.randomUUID())
  const id = draftId ?? newId
  const [draft, setDraft] = useState<BillDraft | null | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    loadDraft(id)
      .catch(() => null) // no storage on this browser: the form still works, it just isn't kept
      .then((found) => {
        if (!cancelled) setDraft(found)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (draft === undefined) return null // a few milliseconds
  if (!draft && !file) return <Navigate to={`/supervisor/projects/${projectId}/upload`} replace />
  return <BillForm key={id} id={id} projectId={projectId} file={file ?? null} unclear={unclear} draft={draft} fromProject={fromProject} />
}

function BillForm({
  id,
  projectId,
  file,
  unclear,
  draft,
  fromProject,
}: {
  id: string
  projectId: string
  file: File | null
  unclear: boolean
  draft: BillDraft | null
  fromProject: boolean
}) {
  const sideScroll = useSideScroll()
  const navigate = useNavigate()
  const { user } = useSession()
  const start = draft?.fields

  // The bill's pages, in order: the photo chosen on the previous screen, then any added here.
  const [pages, setPages] = useState<File[]>(() => draft?.pages ?? (file ? [file] : []))
  const [shownPage, setShownPage] = useState(0)
  const [previewUrls, setPreviewUrls] = useState<string[]>([])
  const [failedPages, setFailedPages] = useState<number[]>(start?.failedPages ?? [])
  const [unclearPages, setUnclearPages] = useState<number[]>(start?.unclearPages ?? (unclear ? [0] : []))
  // Photos just added, waiting to be cropped and checked one after the other.
  const [toReview, setToReview] = useState<{ files: File[]; from: 'camera' | 'gallery' } | null>(null)
  // The server found no writing in the photo: asked to retake it (or keep it anyway).
  const [unreadable, setUnreadable] = useState(false)
  // How many pages the last reading that worked covered.
  const [readCount, setReadCount] = useState(start?.readCount ?? 0)
  const addCameraInput = useRef<HTMLInputElement>(null)
  const addGalleryInput = useRef<HTMLInputElement>(null)
  // Each page is shrunk once, then read (with the others) and sent.
  const shrunk = useRef(new Map<File, Promise<File>>(draft?.pages.map((page) => [page, Promise.resolve(page)])))
  const [vendor, setVendor] = useState(start?.vendor ?? '')
  // Goods (materials delivered) unless the supervisor says it's a service bill (labour, hire).
  const [billType, setBillType] = useState<BillType>(start?.billType ?? 'goods')
  // What the reader said the bill is (and how sure), until the supervisor picks one themselves.
  const [typeRead, setTypeRead] = useState<{ type: BillType; mark: Mark } | null>(start?.typeRead ?? null)
  const typeChosen = useRef(start?.typeChosen ?? false)
  // How soon it should be paid: the one thing the supervisor always has to pick.
  const [priority, setPriority] = useState<PaymentPriority | null>(start?.priority ?? null)
  const [invoiceNumber, setInvoiceNumber] = useState(start?.invoiceNumber ?? '')
  const [billDate, setBillDate] = useState(start?.billDate ?? '')
  const [poNumber, setPoNumber] = useState(start?.poNumber ?? '')
  const [rows, setRows] = useState<ItemRow[]>(start?.rows ?? [emptyRow()])
  const [amounts, setAmounts] = useState<Amounts>(start?.amounts ?? emptyAmounts)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  // "Send" was tapped while the photo was still being read.
  const [sendAfterReading, setSendAfterReading] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  // What reading the pages filled in.
  const [reading, setReading] = useState<'idle' | 'reading' | 'filled' | 'none'>(start?.scanId ? 'filled' : 'idle')
  const [scanId, setScanId] = useState<number | null>(start?.scanId ?? null)
  // Whether the pages as they are now have been read (a bill opened again isn't read twice).
  const [readPages, setReadPages] = useState<File[] | null>(() => (draft && start?.readDone ? draft.pages : null))
  const [marks, setMarks] = useState<Partial<Record<ReadText | AmountKey, Mark>>>(start?.marks ?? {})
  // What the photo said, to mark a value the supervisor then changed as EDITED.
  const [readValues, setReadValues] = useState<Partial<Record<ReadText | AmountKey, string>>>(start?.readValues ?? {})
  const typed = useRef({ text: { vendor, invoiceNumber, billDate, poNumber }, rows, amounts })
  // What the last reading put in each field (and the rows), so reading again after a page is
  // added or removed updates only what the supervisor hasn't changed since.
  const lastFill = useRef<{ values: Partial<Record<ReadText | AmountKey, string>>; rows: string | null }>(
    start?.lastFill ?? { values: {}, rows: null },
  )

  useEffect(() => {
    typed.current = { text: { vendor, invoiceNumber, billDate, poNumber }, rows, amounts }
  }, [vendor, invoiceNumber, billDate, poNumber, rows, amounts])

  useEffect(() => {
    const urls = pages.map((page) => URL.createObjectURL(page))
    setPreviewUrls(urls)
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [pages])

  function shrink(page: File) {
    let made = shrunk.current.get(page)
    if (!made) {
      made = compressImage(page)
      shrunk.current.set(page, made)
    }
    return made
  }

  // Keep the unfinished form on the phone: the photos as soon as they're taken, the details a
  // moment after each change, and at once when the app goes to the background or the screen closes.
  const fields: Omit<BillFields, 'typeChosen' | 'lastFill'> = {
    vendor,
    billType,
    typeRead,
    priority,
    invoiceNumber,
    billDate,
    poNumber,
    rows,
    amounts,
    scanId,
    readDone: readPages === pages,
    readCount,
    failedPages,
    unclearPages,
    marks,
    readValues,
  }
  const latest = useRef({ fields, pages })
  const savedPages = useRef<File[] | null>(draft?.pages ?? null)
  const saved = useRef(draft ? JSON.stringify(draft.fields) : '')
  // Sent or queued: nothing more to keep.
  const finished = useRef(false)
  const userId = user?.id ?? 0
  const save = useCallback(async () => {
    const now = (): BillFields => ({ ...latest.current.fields, typeChosen: typeChosen.current, lastFill: lastFill.current })
    const photos = latest.current.pages
    const text = JSON.stringify(now())
    const newPages = savedPages.current !== photos
    if (finished.current || photos.length === 0 || (text === saved.current && !newPages)) return
    saved.current = text
    savedPages.current = photos
    try {
      const files = newPages ? await Promise.all(photos.map(shrink)) : null
      if (finished.current) return
      // Shrinking a photo takes a moment: write the details as they are now, not as they were
      // before it, or something typed meanwhile would be overwritten.
      const newest = now()
      saved.current = JSON.stringify(newest)
      await saveDraft({ id, projectId, userId, savedAt: new Date().toISOString(), fields: newest }, files)
    } catch {
      // No room or no storage: the form carries on, it just isn't kept.
      saved.current = ''
      savedPages.current = null
    }
    // shrink only reads a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, projectId, userId])
  const fieldsText = JSON.stringify(fields)
  useEffect(() => {
    latest.current = { fields, pages }
    const timer = window.setTimeout(() => void save(), savedPages.current === pages ? SAVE_AFTER_MS : 0)
    return () => window.clearTimeout(timer)
    // fieldsText stands for every field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldsText, pages, save])
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void save()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      void save()
    }
  }, [save])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  // Read the bill as soon as it's shown (or the signal is back), and fill in only what hasn't been
  // typed yet. A bill sent without it having been read is read when it reaches the server.
  // When a page is added or removed, every page is read again (as one bill) a moment later.
  useEffect(() => {
    if (!online || pages.length === 0 || readPages === pages) return
    let cancelled = false
    // From now on, so "Send" waits for it and the photos aren't read a second time at the server.
    setReading('reading')
    const timer = window.setTimeout(
      () =>
        void (async () => {
          const photos = await Promise.all(pages.map(shrink))
          if (cancelled) return
          const result = await readBill(photos)
          if (cancelled) return
          if (!result) {
            const filledBefore = lastFill.current.rows !== null || Object.keys(lastFill.current.values).length > 0
            // What an earlier reading filled in stays; the pages added since weren't read.
            if (filledBefore) setFailedPages(pages.map((_, i) => i + 1).slice(readCount))
            setReading(filledBefore ? 'filled' : 'none')
            return
          }
          setScanId(result.scanId)
          setReadPages(pages)
          setUnreadable(result.unreadable ?? false)
          setReadCount(pages.length - (result.failedPages?.length ?? 0))
          setFailedPages(result.failedPages ?? [])
          const markOf = (confidence: number) =>
            confidence < result.lowConfidence ? ('check' as const) : ('read' as const)
          const { fields } = result
          const filled: Partial<Record<ReadText | AmountKey, Mark>> = {}
          const asRead: Partial<Record<ReadText | AmountKey, string>> = {}
          // Empty, or still as the last reading left it.
          const free = (key: ReadText | AmountKey, current: string) =>
            !current.trim() || current === lastFill.current.values[key]

          const textSetters: Record<ReadText, (value: string) => void> = {
            vendor: setVendor,
            invoiceNumber: setInvoiceNumber,
            billDate: setBillDate,
            poNumber: setPoNumber,
          }
          for (const key of TEXT_FIELDS) {
            const found = fields[key]
            if (!found || !free(key, typed.current.text[key])) continue
            textSetters[key](found.value)
            filled[key] = markOf(found.confidence)
            asRead[key] = found.value
          }
          const readAmounts: Partial<Amounts> = {}
          for (const { key } of AMOUNT_FIELDS) {
            const found = fields[key]
            if (!found || !free(key, typed.current.amounts[key])) continue
            readAmounts[key] = String(found.value)
            filled[key] = markOf(found.confidence)
            asRead[key] = String(found.value)
          }
          setAmounts((current) => ({ ...current, ...readAmounts }))

          let readRows = false
          const rowsUntouched =
            typed.current.rows.every(isEmptyRow) || rowsKey(typed.current.rows) === lastFill.current.rows
          if (fields.items?.value.length && rowsUntouched) {
            const newRows = fields.items.value.map((row) => ({ ...rowFromItem(row), mark: markOf(row.confidence) }))
            setRows(newRows)
            // A table with a workers column is a labour bill: say so (the supervisor can change it back).
            if (!typeChosen.current && newRows.some((row) => row.workers.trim())) setBillType('service')
            lastFill.current.rows = rowsKey(newRows)
            readRows = true
          }
          // Goods or service, as the reader tells from the item lines (labour, hire…), unless the
          // supervisor already picked one.
          const readType = fields.billType
          if (readType && (readType.value === 'goods' || readType.value === 'service') && !typeChosen.current) {
            setBillType(readType.value)
            setTypeRead({ type: readType.value, mark: markOf(readType.confidence) })
          }
          lastFill.current.values = { ...lastFill.current.values, ...asRead }
          setMarks((before) => ({ ...before, ...filled }))
          setReadValues((before) => ({ ...before, ...asRead }))
          const anyFilled = readRows || lastFill.current.rows !== null || Object.keys(lastFill.current.values).length > 0
          setReading(anyFilled ? 'filled' : 'none')
        })(),
      lastFill.current.rows === null && Object.keys(lastFill.current.values).length === 0 && pages.length === 1 ? 0 : 1200,
    )
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      setReading((now) => (now === 'reading' ? 'idle' : now)) // the signal went, or the pages changed
    }
    // shrink only reads a ref; reading again is for a change of pages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, online])

  function addPages(e: React.ChangeEvent<HTMLInputElement>) {
    const added = Array.from(e.target.files ?? []).slice(0, MAX_PAGES - pages.length)
    const from = e.target === addCameraInput.current ? 'camera' : 'gallery'
    e.target.value = '' // so the same photo can be chosen again after removing it
    if (added.length === 0) return
    // Retaking: the new photo takes the place of the one being checked.
    setToReview((before) => (before ? { ...before, files: [added[0], ...before.files.slice(1)] } : { files: added, from }))
  }

  function addPage(file: File, isUnclear: boolean) {
    setPages((before) => [...before, file])
    if (isUnclear) setUnclearPages((before) => [...before, pages.length])
    setShownPage(pages.length)
    skipPhoto()
  }

  function skipPhoto() {
    setToReview((before) => (before && before.files.length > 1 ? { ...before, files: before.files.slice(1) } : null))
  }

  const retake = () => navigate(`/supervisor/projects/${projectId}/upload`, { state: { fromProject, draftId: id }, replace: true })

  function removePage(index: number) {
    setPages((before) => before.filter((_, i) => i !== index))
    setUnclearPages((before) => before.filter((i) => i !== index).map((i) => (i > index ? i - 1 : i)))
    setShownPage((shown) => Math.max(0, shown > index || shown === pages.length - 1 ? shown - 1 : shown))
  }

  // A value the photo filled in is marked as read (or unclear); once changed, as EDITED.
  const current: Record<ReadText | AmountKey, string> = { vendor, invoiceNumber, billDate, poNumber, ...amounts }
  function markFor(key: ReadText | AmountKey): Mark | undefined {
    const asRead = readValues[key]
    return asRead !== undefined && !sameValue(current[key], asRead) ? 'edited' : marks[key]
  }
  const amountMarks = Object.fromEntries(AMOUNT_FIELDS.map(({ key }) => [key, markFor(key)]))

  // Workers belong to a service bill only: going back to a goods bill clears them.
  function chooseBillType(type: BillType) {
    typeChosen.current = true
    setBillType(type)
    if (type === 'goods') setRows((current) => current.map((row) => (row.workers ? { ...row, workers: '' } : row)))
  }

  function handleSubmit() {
    if (!priority) {
      setShowErrors(true)
      return
    }
    setError(null)
    if (reading === 'reading') setSendAfterReading(true)
    else void send()
  }

  // Tapped "Send" during the reading: it goes as soon as that's done, or after a few seconds. If
  // the photo turns out to have no writing on it, it doesn't go: the form asks for a retake.
  const sendNow = useRef(send)
  useEffect(() => {
    sendNow.current = send
  })
  useEffect(() => {
    if (!sendAfterReading) return
    const go = () => {
      setSendAfterReading(false)
      void sendNow.current()
    }
    if (reading !== 'reading') {
      if (unreadable) setSendAfterReading(false)
      else go()
      return
    }
    const timer = window.setTimeout(go, READING_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [sendAfterReading, reading, unreadable])

  async function send() {
    setUploading(true)
    const successPath = `/supervisor/projects/${projectId}/success`
    const delivered = totalQuantity(rows)
    const details: QueuedUploadDetails = {
      vendor,
      item: itemSummary(rows),
      delivered: delivered === null ? '' : String(delivered),
      poNumber,
      items: JSON.stringify(itemsPayload(rows)),
      // Left out while nobody has said which it is: the reading at the server then does.
      billType: typeChosen.current || typeRead || billType === 'service' ? billType : undefined,
      paymentPriority: priority ?? undefined,
      invoiceNumber,
      billDate,
      ...amounts,
      photoUnclear: unclearPages.length > 0 ? '1' : undefined,
      ocrScanId: scanId ?? undefined,
      readOnArrival: readPages === pages ? undefined : '1',
    }
    // Every page, in order, sent (or saved on the phone) together as this one bill.
    const [first, ...rest] = await Promise.all(pages.map(shrink))
    const filename = first.name || 'bill.jpg'
    const morePages = rest.map((page, i) => ({ blob: page, filename: page.name || `bill-page-${i + 2}.jpg` }))

    // Saved on the phone first, then sent: whatever happens on the way, the bill isn't lost.
    let result: SendResult
    let queued: QueuedUpload | null = null
    try {
      queued = await queueUpload(id, projectId, first, filename, details, morePages)
    } catch {
      // This browser can't save it (no room, private browsing): send it straight away instead.
    }
    if (queued) {
      finished.current = true
      await deleteDraft(id).catch(() => {})
      const slow = new Promise<SendResult>((resolve) =>
        window.setTimeout(() => resolve({ outcome: 'waiting', tryOthers: false }), LONGEST_WAIT_MS),
      )
      result = navigator.onLine ? await Promise.race([sendQueued(queued), slow]) : { outcome: 'waiting', tryOthers: false }
      if (result.outcome === 'refused') {
        // Back to an unfinished bill, so it can be corrected here.
        await removeQueued(id)
        finished.current = false
        saved.current = ''
        savedPages.current = null
        void save()
      }
    } else {
      try {
        await api.post(`/api/projects/${projectId}/deliveries`, billForm(first, filename, details, morePages, id))
        finished.current = true
        await deleteDraft(id).catch(() => {})
        result = { outcome: 'sent' }
      } catch {
        result = { outcome: 'refused', message: "It couldn't be sent, and this phone has no room to save it. Try again" }
      }
    }
    if (result.outcome === 'refused') {
      setError(`${result.message}.`)
      setUploading(false)
      return
    }
    // The confirmation takes this form's place, so back from it goes to the project, not to a
    // form that would send the same bill again.
    navigate(successPath, { state: { queued: result.outcome === 'waiting', fromProject }, replace: true })
  }

  return (
    <div className="flex flex-col flex-grow text-ink">
      {toReview && (
        <PhotoReview
          file={toReview.files[0]}
          title={`Page ${pages.length + 1}`}
          retakeLabel={toReview.from === 'camera' ? 'Retake photo' : 'Choose another photo'}
          onRetake={() => (toReview.from === 'camera' ? addCameraInput : addGalleryInput).current?.click()}
          onUse={addPage}
          onCancel={skipPhoto}
        />
      )}
      <ScreenHeader backTo={`/supervisor/projects/${projectId}/upload`} title="Send bill" subtitle="Step 2 of 2 · pick the priority and send" />

      <div className="flex-grow px-5 pt-2 pb-4 flex flex-col gap-5">
        <div className="flex flex-col gap-3">
          <div className="glass rounded-card p-1.5">
            <div className="relative w-full aspect-[4/3] rounded-[14px] bg-camera-bg overflow-hidden">
              {previewUrls[shownPage] && (
                <img
                  src={previewUrls[shownPage]}
                  alt={pages.length > 1 ? `Page ${shownPage + 1} of the bill` : 'The bill you photographed'}
                  className="w-full h-full object-cover"
                />
              )}
              {pages.length > 1 ? (
                <span className="absolute top-2.5 left-2.5 rounded-full bg-black/45 ring-1 ring-white/30 backdrop-blur text-white text-[13px] font-semibold px-3 py-1.5">
                  Page {shownPage + 1} of {pages.length}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={retake}
                  className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 rounded-full bg-black/45 ring-1 ring-white/30 backdrop-blur text-white text-[13px] font-semibold px-3 py-1.5"
                >
                  <IconCamera size={14} stroke="#FFFFFF" />
                  Retake
                </button>
              )}
            </div>

            {/* The bill's pages: tap one to see it, × to take it out, + for the next page. */}
            <div ref={sideScroll} className="flex items-center gap-2 overflow-x-auto px-1 pt-2 pb-1">
              {previewUrls.map((url, i) => (
                <div key={url} className="relative flex-shrink-0 pt-1.5 pr-1.5">
                  <button
                    type="button"
                    onClick={() => setShownPage(i)}
                    aria-label={`Show page ${i + 1}`}
                    aria-current={i === shownPage}
                    className={`relative block w-12 h-12 rounded-[10px] overflow-hidden ring-2 ${
                      i === shownPage ? 'ring-accent' : 'ring-edge/80'
                    }`}
                  >
                    <img src={url} alt="" className="w-full h-full object-cover" />
                    <span className="absolute bottom-0.5 left-0.5 min-w-4 rounded-full bg-black/55 text-white text-[11px] font-semibold leading-4 px-1">
                      {i + 1}
                    </span>
                  </button>
                  {pages.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePage(i)}
                      aria-label={`Remove page ${i + 1}`}
                      className="absolute top-0 right-0 w-5 h-5 rounded-full bg-solid ring-2 ring-card flex items-center justify-center"
                    >
                      <IconClose size={10} stroke="#FFFFFF" />
                    </button>
                  )}
                </div>
              ))}
              {pages.length < MAX_PAGES && (
                <div className="flex-shrink-0 flex items-center gap-1.5 pt-1.5 pl-1">
                  <span className="text-[12.5px] font-semibold text-ink-muted whitespace-nowrap">Add page</span>
                  <button
                    type="button"
                    onClick={() => addCameraInput.current?.click()}
                    aria-label="Add a page with the camera"
                    className="w-10 h-10 rounded-full bg-card/80 ring-1 ring-card flex items-center justify-center"
                  >
                    <IconCamera size={18} stroke="var(--color-accent-ink)" />
                  </button>
                  <button
                    type="button"
                    onClick={() => addGalleryInput.current?.click()}
                    aria-label="Add pages from the gallery"
                    className="w-10 h-10 rounded-full bg-card/80 ring-1 ring-card flex items-center justify-center"
                  >
                    <IconGallery size={18} stroke="var(--color-accent-ink)" />
                  </button>
                  <input ref={addCameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={addPages} />
                  <input ref={addGalleryInput} type="file" accept="image/*" multiple className="hidden" onChange={addPages} />
                </div>
              )}
            </div>
          </div>

          {unreadable && (
            <Notice tone="danger">
              We couldn&apos;t find any writing in {pages.length > 1 ? 'these photos' : 'this photo'}. The office won&apos;t be able to read it either.
              <div className="flex gap-2 mt-3">
                {pages.length === 1 && (
                  <button type="button" onClick={retake} className={`${btnPrimary} px-4 py-2 text-[14px]`}>
                    Retake photo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setUnreadable(false)
                    setUnclearPages(pages.map((_, i) => i))
                  }}
                  className={`${btnSecondary} px-4 py-2 text-[14px]`}
                >
                  Use it anyway
                </button>
              </div>
            </Notice>
          )}
          {failedPages.length > 0 && reading !== 'reading' && (
            <div className="text-[13.5px] font-semibold text-warning-text leading-relaxed px-1" role="status">
              {failedPages.length === 1 ? `Page ${failedPages[0]} couldn't be read` : `Pages ${failedPages.join(', ')} couldn't be read`}
              . The office will check {failedPages.length === 1 ? 'it' : 'them'}.
            </div>
          )}
        </div>

        <div>
          <SectionLabel title="Payment priority" right={<span className="text-[13px] text-ink-muted">How soon to pay it</span>} />
          <PriorityPicker value={priority} onChange={setPriority} invalid={showErrors && !priority} />
        </div>

        <ReadDetails
          lines={detailLines({ vendor, invoiceNumber, billDate, rows, amounts }, markFor)}
          note={detailsNote(reading, reading === 'filled' ? readCount : pages.length, online)}
          open={showDetails}
          onToggle={() => setShowDetails(!showDetails)}
        >
          <BillTypeSwitch
            value={billType}
            onChange={chooseBillType}
            mark={typeRead ? (typeRead.type === billType ? typeRead.mark : 'edited') : undefined}
          />

          <div>
            <SectionLabel title="Bill" />
            <div className="flex flex-col gap-3.5">
              <Field
                id="vendor"
                label={<MarkedLabel label="Vendor" mark={markFor('vendor')} />}
                placeholder={billType === 'service' ? 'e.g. Om Sai Labour Contractor' : 'e.g. UltraTech Cement Ltd'}
                invalid={markFor('vendor') === 'check'}
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
              />
              <div className="grid grid-cols-2 gap-3">
                <Field
                  id="invoice-number"
                  label={<MarkedLabel label="Bill no." mark={markFor('invoiceNumber')} />}
                  placeholder="If printed"
                  invalid={markFor('invoiceNumber') === 'check'}
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                />
                <Field
                  id="bill-date"
                  label={<MarkedLabel label="Bill date" mark={markFor('billDate')} />}
                  type="date"
                  invalid={markFor('billDate') === 'check'}
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                />
              </div>
              <Field
                id="po"
                label={<MarkedLabel label="PO number" mark={markFor('poNumber')} />}
                placeholder="If known"
                invalid={markFor('poNumber') === 'check'}
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
              />
            </div>
          </div>

          <ItemsEditor rows={rows} onChange={setRows} billType={billType} />

          <AmountsCard
            rows={rows}
            amounts={amounts}
            marks={amountMarks}
            onChange={(key, value) => setAmounts((before) => ({ ...before, [key]: value }))}
          />
        </ReadDetails>
      </div>

      <div className="sticky bottom-0 z-10 px-3 pb-[calc(0.75rem+var(--safe-bottom))] pt-2">
        <div className="glass-strong rounded-[24px] p-2.5 flex flex-col gap-2">
          {error && <div className="text-[13.5px] font-semibold text-warning-text text-center pt-1">{error}</div>}
          {showErrors && !priority && (
            <div className="text-[13.5px] font-semibold text-warning-text text-center pt-1">
              Pick how soon to pay it before sending.
            </div>
          )}
          <button onClick={handleSubmit} disabled={uploading || sendAfterReading || unreadable} className={`${btnPrimary} w-full py-4 text-[16px]`}>
            {uploading ? 'Sending…' : sendAfterReading ? 'Reading the bill…' : 'Send to office'}
          </button>
        </div>
      </div>
    </div>
  )
}
