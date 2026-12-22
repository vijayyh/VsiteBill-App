import { useCallback, useEffect, useState } from 'react'
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { AmountKey, Amounts, ItemRow, Mark } from './bill'
import { keepStorage } from './offlineQueue'
import type { ReadText } from './readBill'
import type { BillType, PaymentPriority } from './types'

// Unfinished bills. The form saves itself here as it's filled in, so a bill survives the app being
// closed, the phone restarting or a wrong tap. It's removed when the bill is sent (or queued), or
// when the supervisor deletes it. A database of its own, so the queue's never has to be upgraded.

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
  pages: File[]
}

interface DraftsDB extends DBSchema {
  drafts: { key: string; value: DraftSummary }
  // Apart from the fields, so typing doesn't write the photos again each time.
  pages: { key: string; value: File[] }
}

let dbPromise: Promise<IDBPDatabase<DraftsDB>> | null = null

function getDb() {
  dbPromise ??= openDB<DraftsDB>('siteverify-drafts', 1, {
    upgrade(db) {
      db.createObjectStore('drafts', { keyPath: 'id' })
      db.createObjectStore('pages')
    },
  })
  return dbPromise
}

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

/** Saves the form; `pages` only when they changed. */
export async function saveDraft(draft: DraftSummary, pages: File[] | null) {
  const db = await getDb()
  const tx = db.transaction(['drafts', 'pages'], 'readwrite')
  await Promise.all([
    tx.objectStore('drafts').put(draft),
    pages ? tx.objectStore('pages').put(pages, draft.id) : undefined,
    tx.done,
  ])
  if (pages) keepStorage()
  notify()
}

export async function loadDraft(id: string): Promise<BillDraft | null> {
  const db = await getDb()
  const [draft, pages] = await Promise.all([db.get('drafts', id), db.get('pages', id)])
  return draft && pages?.length ? { ...draft, pages } : null
}

export async function deleteDraft(id: string) {
  const db = await getDb()
  const tx = db.transaction(['drafts', 'pages'], 'readwrite')
  await Promise.all([tx.objectStore('drafts').delete(id), tx.objectStore('pages').delete(id), tx.done])
  notify()
}

/** This person's unfinished bills (for one project, or all), newest first. */
export function useDrafts(userId: number | undefined, projectId?: string) {
  const [drafts, setDrafts] = useState<BillDraft[]>([])
  const refresh = useCallback(() => {
    void (async () => {
      const db = await getDb()
      const mine = (await db.getAll('drafts')).filter((d) => d.userId === userId && (!projectId || d.projectId === projectId))
      const full = await Promise.all(mine.map((d) => loadDraft(d.id)))
      setDrafts(full.filter((d) => d !== null).sort((a, b) => b.savedAt.localeCompare(a.savedAt)))
    })().catch(() => {}) // no storage (private browsing): there are no drafts to show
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
