import { Image, type ImageContentFit } from 'expo-image'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { authedImageSource, retryDelay } from '../lib/api'

/**
 * A protected bill photo (/uploads/…): the request carries the login token, and the server answers
 * with a short-lived link to the stored file. Lists render these lazily (only rows on screen
 * load), like the web app's lazy thumbnails.
 */
export function AuthImage({ src, fit = 'cover' }: { src: string; fit?: ImageContentFit }) {
  // A failed load is tried again by itself (3 s, 6 s, 12 s… at most 5 more): the photo store or
  // the signal usually comes back. `tries` remounts the image, which makes it ask again.
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    if (!failed || tries >= 5) return
    const timer = setTimeout(() => {
      setFailed(false)
      setTries(tries + 1)
    }, retryDelay(tries))
    return () => clearTimeout(timer)
  }, [failed, tries])
  if (failed) return <View style={StyleSheet.absoluteFill} />
  return (
    <Image
      key={tries}
      source={authedImageSource(src)}
      style={StyleSheet.absoluteFill}
      contentFit={fit}
      cachePolicy="memory-disk"
      recyclingKey={src}
      transition={150}
      onError={() => setFailed(true)}
    />
  )
}
