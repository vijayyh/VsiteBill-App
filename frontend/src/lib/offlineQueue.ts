import { useCallback, useEffect, useState } from 'react'
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { api, ApiError, getToken } from './api'

export interface QueuedUploadDetails {
  vendor: string
  /** The item names joined, and their quantities added up (what the waiting card shows). */
  item: string
  delivered: string
  poNumber: string
  /** The goods rows, as JSON text (see bill.ts). Missing on bills queued before items existed. */
  items?: string
  /** "goods" or "service". Missing on bills queued before bills had a type (goods). */
  billType?: string
  /** How soon to pay it (critical | high | medium | low). Missing on bills queued before this. */
  paymentPriority?: string
  invoiceNumber?: string
  billDate?: string
  taxableAmount?: string
  cgst?: string
  sgst?: string
  igst?: string
  totalAmount?: string
  /** "1" when it's sent although the photo is hard to read. */
  photoUnclear?: string
  /** "1" when its photos weren't (all) read here: the server reads them once the bill arrives. */
  readOnArrival?: string
  /** The photo reading the form was filled in from, if any (see readBill.ts). */
  ocrScanId?: number
}

const OPTIONAL_DETAILS = [
  'items',
  'billType',
  'paymentPriority',
  'invoiceNumber',
  'billDate',
  'taxableAmount',
  'cgst',
  'sgst',
  'igst',
  'totalAmount',
  'photoUnclear',
  'readOnArrival',
] as const

/** A bill's pages after the first (the first is the queued item's own blob and filename). */
export interface MorePage {
  blob: Blob
  filename: string
}

/** The form a bill is sent as, whether straight away or later from the queue: one "photo" part
 * per page, in page order. */
export function billForm(photo: Blob, filename: string, details: QueuedUploadDetails, morePages: MorePage[] = [], id?: string) {
  const form = new FormData()
  // The bill's own id: the server stores each id once, however often it's sent.
  if (id) form.append('clientId', id)
  form.append('photo', photo, filename)
  for (const page of morePages) form.append('photo', page.blob, page.filename)
  form.append('vendor', details.vendor)
  form.append('item', details.item)
  form.append('delivered', details.delivered)
  form.append('poNumber', details.poNumber)
  for (const key of OPTIONAL_DETAILS) {
    const value = details[key]
    if (value) form.append(key, value)
  }
  if (details.ocrScanId) form.append('ocrScanId', String(details.ocrScanId))
  return form
}

/** Why a bill is still on the phone when it isn't just waiting for signal. */
export interface QueueProblem {
  /** refused: the server won't take it as it is. unassigned: not on this project at the moment. */
  kind: 'refused' | 'unassigned'
  message: string
}

export interface QueuedUpload extends QueuedUploadDetails {
  id: string
  projectId: string
  blob: Blob
  filename: string
  /** Pages 2, 3, … of the bill. Missing on bills queued before bills had pages. */
  morePages?: MorePage[]
  problem?: QueueProblem
  createdAt: string
}

interface SiteVerifyDB extends DBSchema {
  pendingUploads: {
    key: string
    value: QueuedUpload
    indexes: { 'by-project': string }
  }
}

let dbPromise: Promise<IDBPDatabase<SiteVerifyDB>> | null = null

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<SiteVerifyDB>('siteverify', 1, {
      upgrade(db) {
        const store = db.createObjectStore('pendingUploads', { keyPath: 'id' })
        store.createIndex('by-project', 'projectId')
      },
    })
  }
  return dbPromise
}

type Listener = () => void
const listeners = new Set<Listener>()
function notifyListeners() {
  listeners.forEach((listener) => listener())
}

/** Subscribe to any change in the queue (item added, removed, or flushed). Returns an unsubscribe fn. */
export function subscribeQueue(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Asks the browser not to clear this site's storage when the phone runs low on space. */
export function keepStorage() {
  void navigator.storage?.persist?.().catch(() => {})
}

/** Saves a bill on the phone, ready to send. `id` is the bill's own (its unfinished form's). */
export async function queueUpload(
  id: string,
  projectId: string,
  blob: Blob,
  filename: string,
  details: QueuedUploadDetails,
  morePages: MorePage[] = [],
): Promise<QueuedUpload> {
  const db = await getDb()
  const record: QueuedUpload = {
    id,
    projectId,
    blob,
    filename,
    morePages,
    createdAt: new Date().toISOString(),
    ...details,
  }
  await db.put('pendingUploads', record)
  keepStorage()
  notifyListeners()
  return record
}

export async function listQueued(projectId?: string): Promise<QueuedUpload[]> {
  const db = await getDb()
  if (projectId) return db.getAllFromIndex('pendingUploads', 'by-project', projectId)
  return db.getAll('pendingUploads')
}

export async function removeQueued(id: string) {
  const db = await getDb()
  await db.delete('pendingUploads', id)
  notifyListeners()
}

// How long one bill may take to send on a very slow connection before it's tried again later.
const SEND_TIMEOUT_MS = 5 * 60_000
// After the server fails, a bill waits 20 s before the next try, then 40 s, 80 s… up to 10 min, so
// an outage doesn't use up the phone's data and battery.
const FIRST_WAIT_MS = 20_000
const LONGEST_WAIT_MS = 10 * 60_000
const waits = new Map<string, { tries: number; until: number }>()

function waitLonger(id: string) {
  const tries = (waits.get(id)?.tries ?? 0) + 1
  waits.set(id, { tries, until: Date.now() + Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (tries - 1)) })
}

async function setProblem(item: QueuedUpload, problem: QueueProblem | undefined) {
  if (item.problem?.message === problem?.message) return
  const db = await getDb()
  // Read again: it may have been sent or deleted meanwhile, and must not come back.
  const tx = db.transaction('pendingUploads', 'readwrite')
  const current = await tx.store.get(item.id)
  if (current) await tx.store.put({ ...current, problem })
  await tx.done
  notifyListeners()
}

/** How sending one bill went. Whatever the answer, only "sent" takes it off the phone. */
export type SendResult =
  | { outcome: 'sent' }
  /** Not now (no signal, server trouble, login expired…): it's tried again by itself. */
  | { outcome: 'waiting'; tryOthers: boolean }
  /** The server won't take it as it is: it stays on the phone, marked, for the supervisor. */
  | { outcome: 'refused'; message: string }

const sending = new Map<string, Promise<SendResult>>()

/** Sends one queued bill. Asked twice at once (the form and the automatic retry), it's sent once. */
export function sendQueued(item: QueuedUpload): Promise<SendResult> {
  let result = sending.get(item.id)
  if (!result) {
    result = send(item).finally(() => sending.delete(item.id))
    sending.set(item.id, result)
  }
  return result
}

async function send(item: QueuedUpload): Promise<SendResult> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), SEND_TIMEOUT_MS)
  try {
    const answer = await api.post<{ delivery?: { id: number } } | null>(
      `/api/projects/${item.projectId}/deliveries`,
      billForm(item.blob, item.filename, item, item.morePages, item.id),
      controller.signal,
    )
    // Some site and hotel Wi-Fi answers everything with its own login page: that isn't our server.
    if (!answer?.delivery) throw new Error('Not an answer from the server')
  } catch (err) {
    if (!(err instanceof ApiError)) {
      // Nothing reached the server, or its answer never came back. Sending again is safe either
      // way: the server knows the bill by its id.
      return { outcome: 'waiting', tryOthers: false }
    }
    if (err.status === 401) return { outcome: 'waiting', tryOthers: false } // sends after the next login
    if (err.status >= 500 || err.status === 408 || err.status === 429) {
      waitLonger(item.id)
      // The whole server is down (502–504) or busy (408, 429); a 500 may be about this bill only.
      return { outcome: 'waiting', tryOthers: err.status === 500 }
    }
    if (err.status === 403) {
      // Not (or no longer) assigned to this bill's project: it sends once the admin assigns it again.
      waitLonger(item.id)
      await setProblem(item, { kind: 'unassigned', message: err.message })
      return { outcome: 'waiting', tryOthers: true }
    }
    const message = err.status === 413 ? 'The photos are too large to send' : err.message
    await setProblem(item, { kind: 'refused', message })
    return { outcome: 'refused', message }
  } finally {
    window.clearTimeout(timer)
  }
  waits.delete(item.id)
  await removeQueued(item.id)
  return { outcome: 'sent' }
}

/** "Try again" on a bill the server refused. */
export async function retryQueued(item: QueuedUpload): Promise<SendResult> {
  waits.delete(item.id)
  await setProblem(item, undefined)
  return sendQueued({ ...item, problem: undefined })
}

let flushing = false

/**
 * Attempts to upload every queued bill. A bill is only ever taken off the phone once the server has
 * confirmed it. Stops when the server can't be reached; a bill the server refuses is kept and
 * marked, and doesn't hold up the others. Logged out, it waits for the next login.
 */
export async function flushQueue(): Promise<{ uploaded: number; remaining: number }> {
  if (flushing || !navigator.onLine || !getToken()) {
    return { uploaded: 0, remaining: (await listQueued()).length }
  }
  flushing = true
  let uploaded = 0
  try {
    for (const item of await listQueued()) {
      if (item.problem?.kind === 'refused' || (waits.get(item.id)?.until ?? 0) > Date.now()) continue
      const result = await sendQueued(item)
      if (result.outcome === 'sent') uploaded += 1
      if (result.outcome === 'waiting' && !result.tryOthers) break
    }
  } finally {
    flushing = false
  }
  return { uploaded, remaining: (await listQueued()).length }
}

/** Live list of queued (not-yet-uploaded) photos — for one project, or all when omitted. */
export function useQueuedUploads(projectId?: string) {
  const [items, setItems] = useState<QueuedUpload[]>([])

  const refresh = useCallback(() => {
    listQueued(projectId).then(setItems)
  }, [projectId])

  useEffect(() => {
    refresh()
    return subscribeQueue(refresh)
  }, [refresh])

  return items
}

/**
 * Mount once near the app root. Flushes the queue on load (in case the device
 * was offline last time the app was open) and again every time the browser
 * reports it has regained connectivity — which is the moment a supervisor's
 * queued photos should actually reach the server.
 */
export function useAutoFlushOfflineQueue() {
  useEffect(() => {
    flushQueue()

    const onOnline = () => {
      waits.clear()
      void flushQueue()
    }
    window.addEventListener('online', onOnline)

    // Belt-and-braces: on a flaky site connection the browser's online/offline
    // events don't always fire reliably, so also retry periodically.
    const interval = window.setInterval(flushQueue, 20_000)

    return () => {
      window.removeEventListener('online', onOnline)
      window.clearInterval(interval)
    }
  }, [])
}
