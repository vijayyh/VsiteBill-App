import { Image, StyleSheet } from 'react-native'

/**
 * A photo that is on the phone itself (just taken, unfinished or waiting to send), filling its parent.
 *
 * Uses React Native's own Image on purpose, not expo-image: expo-image loads everything through a few
 * shared threads, and on a weak signal the thumbnails still downloading hold them all, so the photo
 * just taken stayed black on the crop screen (seen 2026-12-31). This one has its own queue.
 */
export function LocalPhoto({ uri, fit = 'cover', label }: { uri?: string; fit?: 'cover' | 'stretch'; label?: string }) {
  if (!uri) return null
  return <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode={fit} fadeDuration={0} accessibilityLabel={label} />
}
