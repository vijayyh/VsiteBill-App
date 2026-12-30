import Storage from 'expo-sqlite/kv-store'
import { useState } from 'react'

// Same as the web app's frontend/src/lib/listView.ts.

/** How a list of bills is shown, like the views of a folder in Windows. */
export type ListView = 'list' | 'large' | 'tiles' | 'small'

export const LIST_VIEWS: { key: ListView; label: string }[] = [
  { key: 'list', label: 'List' },
  { key: 'large', label: 'Large photos' },
  { key: 'tiles', label: 'Tiles' },
  { key: 'small', label: 'Small list' },
]

const KEY = 'siteverify.listView'

/** The view picked for the office's and admin's bill lists, remembered on this phone. */
export function useListView(): [ListView, (view: ListView) => void] {
  const [view, setView] = useState<ListView>(() => {
    try {
      const saved = Storage.getItemSync(KEY)
      return LIST_VIEWS.find((v) => v.key === saved)?.key ?? 'list'
    } catch {
      return 'list'
    }
  })
  return [
    view,
    (next) => {
      setView(next)
      try {
        Storage.setItemSync(KEY, next)
      } catch {
        // Storage full or blocked: the view then lasts until the screen is left.
      }
    },
  ]
}

/** The bills as the list's rows: two side by side in Large photos and Tiles, else one. (Rows of our
 *  own, because a FlatList can't change its number of columns without starting over.) */
export function billRows<B>(bills: B[], view: ListView): B[][] {
  const perRow = view === 'large' || view === 'tiles' ? 2 : 1
  const rows: B[][] = []
  for (let i = 0; i < bills.length; i += perRow) rows.push(bills.slice(i, i + perRow))
  return rows
}

/** The space under a row in each view. */
export const ROW_GAP: Record<ListView, number> = { list: 10, large: 10, tiles: 8, small: 6 }
