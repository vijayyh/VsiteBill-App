import NetInfo, { type NetInfoState } from '@react-native-community/netinfo'
import { Directory, File, Paths } from 'expo-file-system'
import * as SQLite from 'expo-sqlite'
import { useCallback, useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { api, ApiError, getToken } from './api'

// Same behaviour as the web app's offline queue (frontend/src/lib/offlineQueue.ts): a bill made
// with no signal is stored on the phone and sent automatically once there's a connection. Here
// the details go in SQLite and the photo is copied into the app's own document storage (the
// system may clear the cache, never this).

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

/** The details beyond the first four, kept together as JSON in the queue's `details` column. */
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
type ExtraDetails = Partial<Pick<QueuedUploadDetails, (typeof OPTIONAL_DETAILS)[number] | 'ocrScanId'>> & {
  morePages?: MorePage[]
}

/** A bill's pages after the first (the first is the queued item's own uri and filename). */
export interface MorePage {
  uri: string
  filename: string
}

function extraDetails(details: QueuedUploadDetails): ExtraDetails {
  const extra: ExtraDetails = {}
  for (const key of OPTIONAL_DETAILS) if (details[key]) extra[key] = details[key]
  if (details.ocrScanId) extra.ocrScanId = details.ocrScanId
  return extra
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
  /** Local file of the photo, ready to show or send. */
  uri: string
  filename: string
  /** Pages 2, 3, … of the bill, also local files. Missing on bills queued before bills had pages. */
  morePages?: MorePage[]
  problem?: QueueProblem
  createdAt: string
}

interface Row {
  id: string
  project_id: string
  file_uri: string
  filename: string
  vendor: string
  item: string
  delivered: string
  po_number: string
  created_at: string
  details: string | null
  problem: string | null
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null

function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('siteverify.db')
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS pending_uploads (
          id TEXT PRIMARY KEY NOT NULL,
          project_id TEXT NOT NULL,
          file_uri TEXT NOT NULL,
          filename TEXT NOT NULL,
          vendor TEXT NOT NULL,
          item TEXT NOT NULL,
          delivered TEXT NOT NULL,
          po_number TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS pending_uploads_project ON pending_uploads (project_id);
      `)
      // Added with the items table and amounts: a phone may still hold bills queued before then.
      const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(pending_uploads)')
      if (!columns.some((column) => column.name === 'details')) {
        await db.execAsync('ALTER TABLE pending_uploads ADD COLUMN details TEXT')
      }
      if (!columns.some((column) => column.name === 'problem')) {
        await db.execAsync('ALTER TABLE pending_uploads ADD COLUMN problem TEXT')
      }
      return db
    })()
  }
  return dbPromise
}

function parseDetails(text: string | null): ExtraDetails {
  try {
    return text ? (JSON.parse(text) as ExtraDetails) : {}
  } catch {
    return {}
  }
}

const toUpload = (row: Row): QueuedUpload => ({
  id: row.id,
  projectId: row.project_id,
  uri: row.file_uri,
  filename: row.filename,
  vendor: row.vendor,
  item: row.item,
  delivered: row.delivered,
  poNumber: row.po_number,
  createdAt: row.created_at,
  ...parseDetails(row.details),
  problem: row.problem ? (JSON.parse(row.problem) as QueueProblem) : undefined,
})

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

function pendingDir() {
  const dir = new Directory(Paths.document, 'pending-uploads')
  if (!dir.exists) dir.create({ intermediates: true })
  return dir
}

/** A bill's own id, given when its first photo is taken: the server stores each id only once. */
export function newBillId() {
  const random = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')
  return `${Date.now().toString(36)}-${random()}-${random()}`
}

/** Saves a bill on the phone, ready to send. `id` is the bill's own (its unfinished form's). */
export async function queueUpload(
  id: string,
  projectId: string,
  photoUri: string,
  filename: string,
  details: QueuedUploadDetails,
  morePages: MorePage[] = [],
): Promise<QueuedUpload> {
  const db = await getDb()
  const stored = new File(pendingDir(), `${id}.jpg`)
  // Waited for: the bill only counts as saved once its photos really are. (Saved once before and then
  // sent back to the form to be corrected, it's written again.)
  await new File(photoUri).copy(stored, { overwrite: true })
  // The bill's other pages are kept next to it, listed (in order) with the other details.
  const storedPages: MorePage[] = []
  for (const [i, page] of morePages.entries()) {
    const file = new File(pendingDir(), `${id}-p${i + 2}.jpg`)
    await new File(page.uri).copy(file, { overwrite: true })
    storedPages.push({ uri: file.uri, filename: page.filename })
  }
  const record: QueuedUpload = {
    id,
    projectId,
    uri: stored.uri,
    filename,
    morePages: storedPages,
    createdAt: new Date().toISOString(),
    ...details,
  }
  await db.runAsync(
    `INSERT OR REPLACE INTO pending_uploads (id, project_id, file_uri, filename, vendor, item, delivered, po_number, created_at, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      projectId,
      record.uri,
      filename,
      details.vendor,
      details.item,
      details.delivered,
      details.poNumber,
      record.createdAt,
      JSON.stringify({ ...extraDetails(details), morePages: storedPages }),
    ],
  )
  notifyListeners()
  return record
}

export async function listQueued(projectId?: string): Promise<QueuedUpload[]> {
  const db = await getDb()
  const rows = projectId
    ? await db.getAllAsync<Row>('SELECT * FROM pending_uploads WHERE project_id = ? ORDER BY created_at', [projectId])
    : await db.getAllAsync<Row>('SELECT * FROM pending_uploads ORDER BY created_at')
  return rows.map(toUpload)
}

export async function removeQueued(item: QueuedUpload) {
  const db = await getDb()
  await db.runAsync('DELETE FROM pending_uploads WHERE id = ?', [item.id])
  for (const uri of [item.uri, ...(item.morePages ?? []).map((page) => page.uri)]) {
    try {
      const file = new File(uri)
      if (file.exists) file.delete()
    } catch {
      // The row is gone either way; a leftover file is harmless.
    }
  }
  notifyListeners()
}

/** The bill's form data, as the API expects it (same fields as the web app sends): one "photo"
 * part per page, in page order. */
export function billForm(photoUri: string, filename: string, details: QueuedUploadDetails, morePages: MorePage[] = [], id?: string) {
  const form = new FormData()
  // The bill's own id: the server stores each id once, however often it's sent.
  if (id) form.append('clientId', id)
  // The photo parts, readable by both fetch implementations: Expo's default fetch reads the file
  // through bytes(); React Native's own fetch sends the { uri, name, type } shape. Either way the
  // server gets a JPEG with this filename, as the browser sends it on the web.
  for (const page of [{ uri: photoUri, filename }, ...morePages]) {
    const photo = { uri: page.uri, name: page.filename, type: 'image/jpeg', bytes: () => new File(page.uri).bytes() }
    form.append('photo', photo as unknown as Blob)
  }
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

const connected = (state: NetInfoState) => state.isConnected !== false && state.isInternetReachable !== false

export async function isOnline() {
  return connected(await NetInfo.fetch())
}

/** Whether there's a connection, followed live. Null for the moment before the phone has said. */
export function useOnline() {
  const [online, setOnline] = useState<boolean | null>(null)
  useEffect(() => NetInfo.addEventListener((state) => setOnline(connected(state))), [])
  return online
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
  // An update, never an insert: a bill sent or deleted meanwhile must not come back.
  await db.runAsync('UPDATE pending_uploads SET problem = ? WHERE id = ?', [problem ? JSON.stringify(problem) : null, item.id])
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
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS)
  try {
    const answer = await api.post<{ delivery?: { id: number } } | null>(
      `/api/projects/${item.projectId}/deliveries`,
      billForm(item.uri, item.filename, item, item.morePages, item.id),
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
    clearTimeout(timer)
  }
  waits.delete(item.id)
  await removeQueued(item)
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
  if (flushing || !getToken() || !(await isOnline())) {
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
    void listQueued(projectId).then(setItems)
  }, [projectId])

  useEffect(() => {
    refresh()
    return subscribeQueue(refresh)
  }, [refresh])

  return items
}

/**
 * Mount once near the app root. Flushes the queue at start-up (in case the phone was offline last
 * time) and again whenever the connection comes back or the app returns to the foreground, plus a
 * periodic retry, since a flaky site connection doesn't always report changes reliably.
 */
export function useAutoFlushOfflineQueue() {
  useEffect(() => {
    void flushQueue()

    let wasConnected = true
    const stopNet = NetInfo.addEventListener((state) => {
      if (connected(state) && !wasConnected) {
        waits.clear()
        void flushQueue()
      }
      wasConnected = connected(state)
    })
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') void flushQueue()
    })
    const interval = setInterval(() => void flushQueue(), 20_000)

    return () => {
      stopNet()
      appState.remove()
      clearInterval(interval)
    }
  }, [])
}
