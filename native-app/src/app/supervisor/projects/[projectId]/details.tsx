import { Image } from 'expo-image'
import * as ImagePicker from 'expo-image-picker'
import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import type { BillType, PaymentPriority } from '../../../../lib/types'
import {
  AmountsCard,
  BillTypeSwitch,
  DateField,
  ItemsEditor,
  MarkedLabel,
  PriorityPicker,
  SectionLabel,
} from '../../../../components/BillParts'
import { ActionBar, Frost, FrostBackdrop, FrostScope } from '../../../../components/Frost'
import { SCREEN_HEADER_HEIGHT, ScreenHeader } from '../../../../components/headers'
import { IconCamera, IconClose, IconGallery } from '../../../../components/icons'
import { PhotoReview } from '../../../../components/PhotoReview'
import { ReadDetails } from '../../../../components/ReadDetails'
import { PageBackground, Screen } from '../../../../components/Screen'
import { T } from '../../../../components/T'
import { Card, Field, Notice, PrimaryButton, SecondaryButton, Tap } from '../../../../components/ui'
import { api } from '../../../../lib/api'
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
} from '../../../../lib/bill'
import { CameraOffError, photographBill, photosFrom } from '../../../../lib/billScanner'
import { compressImage, type Photo } from '../../../../lib/compressImage'
import { deleteDraft, loadDraft, pickFor, saveDraft, type BillDraft, type BillFields } from '../../../../lib/drafts'
import {
  billForm,
  isOnline,
  newBillId,
  queueUpload,
  removeQueued,
  sendQueued,
  useOnline,
  type QueuedUpload,
  type QueuedUploadDetails,
  type SendResult,
} from '../../../../lib/offlineQueue'
import type { NewPhoto } from '../../../../lib/photoCheck'
import { readBill, type ReadText } from '../../../../lib/readBill'
import { useSession } from '../../../../lib/session'
import { colors, edge, ring, surface } from '../../../../lib/theme'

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

// Same as the web app's bill details form (frontend/src/screens/supervisor/DeliveryDetails.tsx):
// photo, priority, Send. The photo is read as soon as it's shown and fills in what hasn't been typed
// yet; with no signal (or if sending fails on the way), the bill is saved on the phone, sent later,
// and read when it reaches the server.
// It opens as it was left, if this bill was started before (the app closed, or the supervisor went
// away), else empty with the photo just taken.
export default function DeliveryDetails() {
  const params = useLocalSearchParams<{
    projectId: string
    uri?: string
    width?: string
    height?: string
    fileName?: string
    /** "1": kept although the photo check found it hard to read. */
    unclear?: string
    /** The bill's own id, given when its first photo is taken. */
    draftId?: string
  }>()
  const projectId = params.projectId ?? ''
  const [newId] = useState(newBillId)
  const id = params.draftId || newId
  const [draft, setDraft] = useState<BillDraft | null | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    loadDraft(id)
      .catch(() => null)
      .then((found) => {
        if (!cancelled) setDraft(found)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (draft === undefined) return <Screen>{null}</Screen> // a few milliseconds
  if (!draft && !params.uri) return <Redirect href={`/supervisor/projects/${projectId}/upload`} />
  const photo: Photo | null = params.uri
    ? { uri: params.uri, width: Number(params.width) || 0, height: Number(params.height) || 0, fileName: params.fileName || null }
    : null
  return <BillFormScreen key={id} id={id} projectId={projectId} photo={photo} unclear={params.unclear === '1'} draft={draft} />
}

function BillFormScreen({
  id,
  projectId,
  photo,
  unclear,
  draft,
}: {
  id: string
  projectId: string
  photo: Photo | null
  unclear: boolean
  draft: BillDraft | null
}) {
  const { user } = useSession()
  const userId = user?.id ?? 0
  const start = draft?.fields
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
  const online = useOnline()
  const [barHeight, setBarHeight] = useState(0)
  // The bill's pages, in order: the photo chosen on the previous screen, then any added here.
  const [pages, setPages] = useState<Photo[]>(() => draft?.pages ?? (photo ? [photo] : []))
  const [shownPage, setShownPage] = useState(0)
  const [failedPages, setFailedPages] = useState<number[]>(start?.failedPages ?? [])
  const [unclearPages, setUnclearPages] = useState<number[]>(start?.unclearPages ?? (unclear ? [0] : []))
  // Photos just added, waiting to be cropped and checked one after the other.
  const [toReview, setToReview] = useState<{ photos: NewPhoto[]; from: 'camera' | 'gallery' } | null>(null)
  // The server found no writing in the photo: asked to retake it (or keep it anyway).
  const [unreadable, setUnreadable] = useState(false)
  // How many pages the last reading that worked covered.
  const [readCount, setReadCount] = useState(start?.readCount ?? 0)
  const [problem, setProblem] = useState<string | null>(null)
  // Each page is shrunk once, then read (with the others) and sent.
  const shrunk = useRef(
    new Map<string, Promise<{ uri: string; filename: string }>>(
      draft?.pages.map((page) => [page.uri, Promise.resolve({ uri: page.uri, filename: page.fileName ?? 'bill.jpg' })]),
    ),
  )
  // What reading the pages filled in.
  const [reading, setReading] = useState<'idle' | 'reading' | 'filled' | 'none'>(start?.scanId ? 'filled' : 'idle')
  const [scanId, setScanId] = useState<number | null>(start?.scanId ?? null)
  // Whether the pages as they are now have been read (a bill opened again isn't read twice).
  const [readPages, setReadPages] = useState<Photo[] | null>(() => (draft && start?.readDone ? draft.pages : null))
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

  function shrink(page: Photo) {
    let made = shrunk.current.get(page.uri)
    if (!made) {
      made = compressImage(page)
      shrunk.current.set(page.uri, made)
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
  const savedPages = useRef<Photo[] | null>(draft?.pages ?? null)
  const saved = useRef(draft ? JSON.stringify(draft.fields) : '')
  // Sent or queued: nothing more to keep.
  const finished = useRef(false)
  const save = useCallback(async () => {
    const now = (): BillFields => ({ ...latest.current.fields, typeChosen: typeChosen.current, lastFill: lastFill.current })
    const photos = latest.current.pages
    const text = JSON.stringify(now())
    const newPages = savedPages.current !== photos
    if (finished.current || photos.length === 0 || (text === saved.current && !newPages)) return
    saved.current = text
    savedPages.current = photos
    try {
      const files = newPages
        ? await Promise.all(photos.map(async (photo) => {
            const small = await shrink(photo)
            return { ...photo, uri: small.uri, fileName: small.filename }
          }))
        : null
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
  }, [id, projectId, userId])
  const fieldsText = JSON.stringify(fields)
  useEffect(() => {
    latest.current = { fields, pages }
    const timer = setTimeout(() => void save(), savedPages.current === pages ? SAVE_AFTER_MS : 0)
    return () => clearTimeout(timer)
    // fieldsText stands for every field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldsText, pages, save])
  useEffect(() => {
    const appState = AppState.addEventListener('change', (next) => {
      if (next !== 'active') void save()
    })
    return () => {
      appState.remove()
      void save()
    }
  }, [save])

  // Read the bill as soon as it's shown (or the signal is back), and fill in only what hasn't been
  // typed yet. A bill sent without it having been read is read when it reaches the server.
  // When a page is added or removed, every page is read again (as one bill) a moment later.
  useEffect(() => {
    if (!online || pages.length === 0 || readPages === pages) return
    let cancelled = false
    // From now on, so "Send" waits for it and the photos aren't read a second time at the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReading('reading')
    const firstReading = lastFill.current.rows === null && Object.keys(lastFill.current.values).length === 0
    const timer = setTimeout(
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
      firstReading && pages.length === 1 ? 0 : 1200,
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
      setReading((now) => (now === 'reading' ? 'idle' : now)) // the signal went, or the pages changed
    }
    // shrink only reads a ref; reading again is for a change of pages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, online])

  function reviewPhotos(photos: NewPhoto[], from: 'camera' | 'gallery') {
    const added = photos.slice(0, MAX_PAGES - pages.length)
    if (added.length === 0) return
    // Retaking: the new photo takes the place of the one being checked.
    setToReview((before) => (before ? { ...before, photos: [added[0], ...before.photos.slice(1)] } : { photos: added, from }))
  }

  function addPage(page: Photo, isUnclear: boolean) {
    setPages((before) => [...before, page])
    if (isUnclear) setUnclearPages((before) => [...before, pages.length])
    setShownPage(pages.length)
    skipPhoto()
  }

  function skipPhoto() {
    setToReview((before) => (before && before.photos.length > 1 ? { ...before, photos: before.photos.slice(1) } : null))
  }

  const retake = () => router.dismissTo({ pathname: '/supervisor/projects/[projectId]/upload', params: { projectId, draftId: id } })

  async function addPageWithCamera() {
    setProblem(null)
    await save()
    try {
      const limit = toReview ? 1 : MAX_PAGES - pages.length
      reviewPhotos(await pickFor({ projectId, userId, draftId: id }, () => photographBill(limit)), 'camera')
    } catch (error) {
      setToReview(null) // the message is on the form
      setProblem(
        error instanceof CameraOffError
          ? 'Camera access is off. Allow it in the phone’s settings to photograph bills.'
          : "The camera didn't open. Try again.",
      )
    }
  }

  async function addPagesFromGallery() {
    setProblem(null)
    await save()
    const one = toReview !== null // choosing another instead of the one being checked
    const result = await pickFor({ projectId, userId, draftId: id }, () =>
      ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        allowsMultipleSelection: !one,
        orderedSelection: !one,
        selectionLimit: one ? 1 : MAX_PAGES - pages.length,
      }),
    )
    reviewPhotos(photosFrom(result), 'gallery')
  }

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
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (unreadable) setSendAfterReading(false)
      else go()
      return
    }
    const timer = setTimeout(go, READING_WAIT_MS)
    return () => clearTimeout(timer)
  }, [sendAfterReading, reading, unreadable])

  async function send() {
    setUploading(true)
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
    const [first, ...morePages] = await Promise.all(pages.map(shrink))

    // Saved on the phone first, then sent: whatever happens on the way, the bill isn't lost.
    finished.current = true
    let result: SendResult
    let queued: QueuedUpload | null = null
    try {
      queued = await queueUpload(id, projectId, first.uri, first.filename, details, morePages)
    } catch {
      // The phone can't save it (no room left): send it straight away instead.
    }
    if (queued) {
      const slow = new Promise<SendResult>((resolve) =>
        setTimeout(() => resolve({ outcome: 'waiting', tryOthers: false }), LONGEST_WAIT_MS),
      )
      result = (await isOnline()) ? await Promise.race([sendQueued(queued), slow]) : { outcome: 'waiting', tryOthers: false }
      // Back to an unfinished bill, so it can be corrected here.
      if (result.outcome === 'refused') await removeQueued(queued)
    } else {
      try {
        await api.post(`/api/projects/${projectId}/deliveries`, billForm(first.uri, first.filename, details, morePages, id))
        result = { outcome: 'sent' }
      } catch {
        result = { outcome: 'refused', message: "It couldn't be sent, and this phone has no room to save it. Try again" }
      }
    }
    if (result.outcome === 'refused') {
      finished.current = false
      void save()
      setError(`${result.message}.`)
      setUploading(false)
      return
    }
    // Only now: the form was still showing these photos.
    await deleteDraft(id).catch(() => {})
    router.replace({
      pathname: '/supervisor/projects/[projectId]/success',
      params: result.outcome === 'waiting' ? { projectId, queued: '1' } : { projectId },
    })
  }

  return (
    <Screen>
      {toReview ? (
        <PhotoReview
          photo={toReview.photos[0]}
          title={`Page ${pages.length + 1}`}
          retakeLabel={toReview.from === 'camera' ? 'Retake photo' : 'Choose another photo'}
          onRetake={() => void (toReview.from === 'camera' ? addPageWithCamera() : addPagesFromGallery())}
          onUse={addPage}
          onCancel={skipPhoto}
        />
      ) : null}
      <FrostScope>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <FrostBackdrop style={{ flex: 1 }}>
            <PageBackground />
            <ScrollView
              contentContainerStyle={{ paddingTop: SCREEN_HEADER_HEIGHT + 8, paddingHorizontal: 20, paddingBottom: 16 + barHeight, gap: 20 }}
              keyboardShouldPersistTaps="handled"
            >
              <View style={{ gap: 12 }}>
                <Card style={{ padding: 6 }}>
                  <View style={styles.preview}>
                    {/* The photo is the backdrop the frosted Retake pill blurs. */}
                    <FrostScope>
                      <FrostBackdrop style={StyleSheet.absoluteFill}>
                        <Image
                          source={{ uri: pages[shownPage]?.uri }}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          accessibilityLabel={pages.length > 1 ? `Page ${shownPage + 1} of the bill` : 'The bill you photographed'}
                        />
                      </FrostBackdrop>
                      {pages.length > 1 ? (
                        <View style={styles.pageLabel}>
                          <Frost blur={8} tint="rgba(0, 0, 0, 0.45)" style={{ borderRadius: 999 }} />
                          <T size={13} weight={600} color={colors.white}>
                            Page {shownPage + 1} of {pages.length}
                          </T>
                        </View>
                      ) : (
                        <Tap
                          onPress={retake}
                          style={styles.retake}
                        >
                          <Frost blur={8} tint="rgba(0, 0, 0, 0.45)" style={{ borderRadius: 999 }} />
                          <IconCamera size={14} stroke={colors.white} />
                          <T size={13} weight={600} color={colors.white}>
                            Retake
                          </T>
                        </Tap>
                      )}
                    </FrostScope>
                  </View>

                  {/* The bill's pages: tap one to see it, × to take it out, + for the next page. */}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
                    {pages.map((page, i) => (
                      <View key={page.uri} style={styles.pageThumbWrap}>
                        <Tap
                          onPress={() => setShownPage(i)}
                          accessibilityLabel={`Show page ${i + 1}`}
                          style={[styles.pageThumb, i === shownPage && { borderColor: colors.accent }]}
                        >
                          <Image source={{ uri: page.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                          <View style={styles.pageNumber}>
                            <T size={11} weight={600} color={colors.white}>
                              {i + 1}
                            </T>
                          </View>
                        </Tap>
                        {pages.length > 1 ? (
                          <Tap onPress={() => removePage(i)} accessibilityLabel={`Remove page ${i + 1}`} hitSlop={6} style={styles.removePage}>
                            <IconClose size={10} stroke={colors.white} />
                          </Tap>
                        ) : null}
                      </View>
                    ))}
                    {pages.length < MAX_PAGES ? (
                      <View style={styles.addPage}>
                        <T size={12.5} weight={600} color={colors.inkMuted}>
                          Add page
                        </T>
                        <Tap onPress={() => void addPageWithCamera()} accessibilityLabel="Add a page with the camera" style={styles.addPageButton}>
                          <IconCamera size={18} stroke={colors.accentInk} />
                        </Tap>
                        <Tap onPress={() => void addPagesFromGallery()} accessibilityLabel="Add pages from the gallery" style={styles.addPageButton}>
                          <IconGallery size={18} stroke={colors.accentInk} />
                        </Tap>
                      </View>
                    ) : null}
                  </ScrollView>
                </Card>

                {unreadable ? (
                  <View style={{ gap: 10 }}>
                    <Notice tone="danger">
                      {`We couldn't find any writing in ${pages.length > 1 ? 'these photos' : 'this photo'}. The office won't be able to read it either.`}
                    </Notice>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {pages.length === 1 ? (
                        <PrimaryButton onPress={retake} style={{ flex: 1, paddingVertical: 12 }}>
                          <T size={14} weight={600} color={colors.white}>
                            Retake photo
                          </T>
                        </PrimaryButton>
                      ) : null}
                      <SecondaryButton
                        onPress={() => {
                          setUnreadable(false)
                          setUnclearPages(pages.map((_, i) => i))
                        }}
                        style={{ flex: 1, paddingVertical: 12 }}
                      >
                        <T size={14} weight={600}>
                          Use it anyway
                        </T>
                      </SecondaryButton>
                    </View>
                  </View>
                ) : null}
                {failedPages.length > 0 && reading !== 'reading' ? (
                  <T size={13.5} weight={600} lh={1.625} color={colors.warningText} style={{ paddingHorizontal: 4 }}>
                    {failedPages.length === 1 ? `Page ${failedPages[0]} couldn't be read` : `Pages ${failedPages.join(', ')} couldn't be read`}
                    {`. The office will check ${failedPages.length === 1 ? 'it' : 'them'}.`}
                  </T>
                ) : null}
                {problem ? (
                  <T size={13.5} weight={600} color={colors.warningText} style={{ paddingHorizontal: 4 }}>
                    {problem}
                  </T>
                ) : null}
              </View>

              <View>
                <SectionLabel
                  title="Payment priority"
                  right={
                    <T size={13} color={colors.inkMuted}>
                      How soon to pay it
                    </T>
                  }
                />
                <PriorityPicker value={priority} onChange={setPriority} invalid={showErrors && !priority} />
              </View>

              <ReadDetails
                lines={detailLines({ vendor, invoiceNumber, billDate, rows, amounts }, markFor)}
                note={detailsNote(reading, reading === 'filled' ? readCount : pages.length, online !== false)}
                open={showDetails}
                onToggle={() => setShowDetails(!showDetails)}
              >
                <BillTypeSwitch
                  value={billType}
                  onChange={chooseBillType}
                  mark={typeRead ? (typeRead.type === billType ? typeRead.mark : 'edited') : undefined}
                />

                <View>
                  <SectionLabel title="Bill" />
                  <View style={{ gap: 14 }}>
                    <Field
                      label={<MarkedLabel label="Vendor" mark={markFor('vendor')} />}
                      placeholder={billType === 'service' ? 'e.g. Om Sai Labour Contractor' : 'e.g. UltraTech Cement Ltd'}
                      invalid={markFor('vendor') === 'check'}
                      value={vendor}
                      onChangeText={setVendor}
                    />
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <Field
                        style={{ flex: 1 }}
                        label={<MarkedLabel label="Bill no." mark={markFor('invoiceNumber')} />}
                        placeholder="If printed"
                        invalid={markFor('invoiceNumber') === 'check'}
                        value={invoiceNumber}
                        onChangeText={setInvoiceNumber}
                      />
                      <DateField
                        style={{ flex: 1 }}
                        label={<MarkedLabel label="Bill date" mark={markFor('billDate')} />}
                        invalid={markFor('billDate') === 'check'}
                        value={billDate}
                        onChange={setBillDate}
                      />
                    </View>
                    <Field
                      label={<MarkedLabel label="PO number" mark={markFor('poNumber')} />}
                      placeholder="If known"
                      invalid={markFor('poNumber') === 'check'}
                      value={poNumber}
                      onChangeText={setPoNumber}
                    />
                  </View>
                </View>

                <ItemsEditor rows={rows} onChange={setRows} billType={billType} />

                <AmountsCard rows={rows} amounts={amounts} marks={amountMarks} onChange={(key, value) => setAmounts((before) => ({ ...before, [key]: value }))} />
              </ReadDetails>
            </ScrollView>
          </FrostBackdrop>

          <ActionBar onHeight={setBarHeight}>
            {error ? (
              <T size={13.5} weight={600} color={colors.warningText} style={styles.barMessage}>
                {error}
              </T>
            ) : null}
            {showErrors && !priority ? (
              <T size={13.5} weight={600} color={colors.warningText} style={styles.barMessage}>
                Pick how soon to pay it before sending.
              </T>
            ) : null}
            <PrimaryButton onPress={handleSubmit} disabled={uploading || sendAfterReading || unreadable} style={{ paddingVertical: 16 }}>
              <T size={16} weight={600} color={colors.white}>
                {uploading ? 'Sending…' : sendAfterReading ? 'Reading the bill…' : 'Send to office'}
              </T>
            </PrimaryButton>
          </ActionBar>
        </KeyboardAvoidingView>
        <ScreenHeader title="Send bill" subtitle="Step 2 of 2 · pick the priority and send" />
      </FrostScope>
    </Screen>
  )
}

const styles = StyleSheet.create({
  preview: { width: '100%', aspectRatio: 4 / 3, borderRadius: 14, backgroundColor: colors.cameraBg, overflow: 'hidden' },
  retake: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    ...ring(1, 'rgba(255,255,255,0.3)'),
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  barMessage: { textAlign: 'center', paddingTop: 4 },
  pageLabel: {
    position: 'absolute',
    left: 10,
    top: 10,
    borderRadius: 999,
    ...ring(1, 'rgba(255,255,255,0.3)'),
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, paddingTop: 8, paddingBottom: 4 },
  pageThumbWrap: { paddingTop: 6, paddingRight: 6 },
  pageThumb: {
    width: 48,
    height: 48,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: edge(0.8),
    backgroundColor: colors.cameraBg,
  },
  pageNumber: {
    position: 'absolute',
    left: 2,
    bottom: 2,
    minWidth: 16,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  removePage: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.solid,
    ...ring(2, colors.card),
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPage: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 6, paddingLeft: 4 },
  addPageButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: surface(0.8),
    ...ring(1, edge(1)),
    alignItems: 'center',
    justifyContent: 'center',
  },
})
