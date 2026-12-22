import { Directory, File, Paths } from 'expo-file-system'
import * as ImagePicker from 'expo-image-picker'
import * as SQLite from 'expo-sqlite'
import Storage from 'expo-sqlite/kv-store'
import { useCallback, useEffect, useState } from 'react'
import { emptyAmounts, emptyRow, type AmountKey, type Amounts, type ItemRow, type Mark } from './bill'
import { compressImage, type Photo } from './compressImage'
import { newBillId } from './offlineQueue'
import type { ReadText } from './readBill'
import type { BillType, PaymentPriority } from './types'

// Same as the web app's frontend/src/lib/drafts.ts: unfinished bills. The form saves itself here as
// it's filled in, so a bill survives the app being closed, the phone restarting or a wrong tap. It's
// removed when the bill is sent (or queued), or when the supervisor deletes it. The details go in
// SQLite, the photos in the app's own document storage.

export type FieldKey = ReadText | AmountKey

export interface BillFields {
  vendor: string
  billType: BillType
  typeChosen: boolean
  typeRead: { type: BillType; mark: Mark } | null
  priority: PaymentPriority | null
  invoiceNumber: string
  billDate: string
  poNumber: string
  rows: ItemRow[]
  amounts: Amounts
  /** What reading the photo gave, so it isn't read (and paid for) again. */
  scanId: number | null
  readDone: boolean
  readCount: number
  failedPages: number[]
  /** Pages (0-based) kept although the photo check found them hard to read. Missing on older drafts. */
  unclearPages?: number[]
  marks: Partial<Record<FieldKey, Mark>>
  readValues: Partial<Record<FieldKey, string>>
  lastFill: { values: Partial<Record<FieldKey, string>>; rows: string | null }
}

export interface DraftSummary {
  id: string
  projectId: string
  userId: number
  savedAt: string
  fields: BillFields
}

export interface BillDraft extends DraftSummary {
  pages: Photo[]
}

interface Row {
  id: string
  project_id: string
  user_id: number
  saved_at: string
  fields: string
  pages: string
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null

function getDb() {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync('siteverify-drafts.db')
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS drafts (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        saved_at TEXT NOT NULL,
        fields TEXT NOT NULL,
        pages TEXT NOT NULL
      );
    `)
    return db
  })()
  return dbPromise
}

const toDraft = (row: Row): BillDraft => ({
  id: row.id,
  projectId: row.project_id,
  userId: row.user_id,
  savedAt: row.saved_at,
  fields: JSON.parse(row.fields) as BillFields,
  pages: JSON.parse(row.pages) as Photo[],
})

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

function draftsDir() {
  const dir = new Directory(Paths.document, 'unfinished-bills')
  if (!dir.exists) dir.create({ intermediates: true })
  return dir
}

function deleteFiles(pages: Photo[]) {
  for (const page of pages) {
    try {
      const file = new File(page.uri)
      if (file.exists) file.delete()
    } catch {
      // A leftover file is harmless.
    }
  }
}

/** Copies photos (the camera's are in the cache, which the phone may clear) to be kept with a draft. */
async function keepPages(id: string, pages: Photo[]): Promise<Photo[]> {
  const dir = draftsDir()
  const kept: Photo[] = []
  for (const page of pages) {
    if (page.uri.startsWith(dir.uri)) {
      kept.push(page) // kept already
      continue
    }
    const file = new File(dir, `${id}-${newBillId()}.jpg`)
    await new File(page.uri).copy(file)
    kept.push({ ...page, uri: file.uri })
  }
  return kept
}

// One save at a time, so an older one can't finish last.
let last: Promise<unknown> = Promise.resolve()
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = last.then(work, work)
  last = next.catch(() => {})
  return next
}

/** Saves the form; `pages` (already shrunk) only when they changed. */
export function saveDraft(draft: DraftSummary, pages: Photo[] | null) {
  return inTurn(async () => {
    const db = await getDb()
    const before = await db.getFirstAsync<Row>('SELECT * FROM drafts WHERE id = ?', [draft.id])
    const old = before ? toDraft(before).pages : []
    const kept = pages ? await keepPages(draft.id, pages) : old
    if (kept.length === 0) return
    await db.runAsync(
      'INSERT OR REPLACE INTO drafts (id, project_id, user_id, saved_at, fields, pages) VALUES (?, ?, ?, ?, ?, ?)',
      [draft.id, draft.projectId, draft.userId, draft.savedAt, JSON.stringify(draft.fields), JSON.stringify(kept)],
    )
    // Files the draft no longer uses. While its form is open the form still shows the photos it was
    // given, so replaced copies go only when they were ours and were taken out of the bill.
    if (pages) deleteFiles(old.filter((page) => !kept.some((k) => k.uri === page.uri)))
    notify()
  })
}

export async function loadDraft(id: string): Promise<BillDraft | null> {
  const db = await getDb()
  const row = await db.getFirstAsync<Row>('SELECT * FROM drafts WHERE id = ?', [id])
  return row ? toDraft(row) : null
}

export function deleteDraft(id: string) {
  return inTurn(async () => {
    const db = await getDb()
    const row = await db.getFirstAsync<Row>('SELECT * FROM drafts WHERE id = ?', [id])
    await db.runAsync('DELETE FROM drafts WHERE id = ?', [id])
    if (row) deleteFiles(toDraft(row).pages)
    notify()
  })
}

/** This person's unfinished bills (for one project, or all), newest first. */
export function useDrafts(userId: number | undefined, projectId?: string) {
  const [drafts, setDrafts] = useState<BillDraft[]>([])
  const refresh = useCallback(() => {
    void (async () => {
      const db = await getDb()
      const rows = await db.getAllAsync<Row>('SELECT * FROM drafts WHERE user_id = ? ORDER BY saved_at DESC', [userId ?? 0])
      setDrafts(rows.map(toDraft).filter((d) => !projectId || d.projectId === projectId))
    })().catch(() => {})
  }, [userId, projectId])
  useEffect(() => {
    refresh()
    listeners.add(refresh)
    return () => {
      listeners.delete(refresh)
    }
  }, [refresh])
  return drafts
}

function emptyFields(): BillFields {
  return {
    vendor: '',
    billType: 'goods',
    typeChosen: false,
    typeRead: null,
    priority: null,
    invoiceNumber: '',
    billDate: '',
    poNumber: '',
    rows: [emptyRow()],
    amounts: emptyAmounts(),
    scanId: null,
    readDone: false,
    readCount: 0,
    failedPages: [],
    marks: {},
    readValues: {},
    lastFill: { values: {}, rows: null },
  }
}

// Android may close the app while the camera is open, if the phone is short of memory; the photo
// taken is then handed over at the next start. This remembers which bill it was for.
const CAMERA_KEY = 'siteverify.cameraFor'

/** Opens the camera or the gallery for a bill, remembering it in case the app is closed meanwhile. */
export async function pickFor<T>(bill: { projectId: string; userId: number; draftId?: string }, open: () => Promise<T>): Promise<T> {
  Storage.setItemSync(CAMERA_KEY, JSON.stringify(bill))
  try {
    return await open()
  } finally {
    Storage.removeItemSync(CAMERA_KEY)
  }
}

/** At start-up: a photo taken as the app was closed becomes (a page of) an unfinished bill. */
export async function recoverPhoto(maxPages: number) {
  try {
    const text = Storage.getItemSync(CAMERA_KEY)
    if (!text) return
    const bill = JSON.parse(text) as { projectId: string; userId: number; draftId?: string }
    const result = await ImagePicker.getPendingResultAsync()
    if (!result || !('assets' in result) || !result.assets?.length) {
      Storage.removeItemSync(CAMERA_KEY)
      return
    }
    const photos: Photo[] = []
    for (const { uri, width, height, fileName } of result.assets) {
      const small = await compressImage({ uri, width, height, fileName })
      photos.push({ uri: small.uri, width, height, fileName: small.filename })
    }
    const draft = bill.draftId ? await loadDraft(bill.draftId) : null
    await saveDraft(
      {
        id: draft?.id ?? newBillId(),
        projectId: bill.projectId,
        userId: bill.userId,
        savedAt: new Date().toISOString(),
        fields: draft ? { ...draft.fields, readDone: false } : emptyFields(),
      },
      [...(draft?.pages ?? []), ...photos].slice(0, maxPages),
    )
    Storage.removeItemSync(CAMERA_KEY)
  } catch {
    // Kept for the next start.
  }
}
