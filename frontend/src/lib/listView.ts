import { useState } from 'react'

/** How a list of bills is shown, like the views of a folder in Windows. */
export type ListView = 'list' | 'large' | 'tiles' | 'small'

export const LIST_VIEWS: { key: ListView; label: string }[] = [
  { key: 'list', label: 'List' },
  { key: 'large', label: 'Large photos' },
  { key: 'tiles', label: 'Tiles' },
  { key: 'small', label: 'Small list' },
]

const KEY = 'siteverify.listView'

/** The view picked for the office's and admin's bill lists, remembered on this device. */
export function useListView(): [ListView, (view: ListView) => void] {
  const [view, setView] = useState<ListView>(() => {
    try {
      const saved = localStorage.getItem(KEY)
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
        localStorage.setItem(KEY, next)
      } catch {
        // Storage blocked: the view then lasts until the screen is left.
      }
    },
  ]
}

/** The layout of the bills under the tabs in each view. */
export const LIST_CLASS: Record<ListView, string> = {
  list: 'flex flex-col gap-2.5 desk:grid desk:grid-cols-2 desk:items-start',
  large: 'grid grid-cols-2 gap-2.5 desk:grid-cols-4',
  tiles: 'grid grid-cols-2 gap-2 desk:grid-cols-3',
  small: 'flex flex-col gap-1.5 desk:grid desk:grid-cols-2 desk:gap-2',
}
