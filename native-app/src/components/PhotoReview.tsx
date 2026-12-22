import { Image } from 'expo-image'
import { useEffect, useRef, useState } from 'react'
import { Modal, StyleSheet, View, type GestureResponderEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path, Polygon } from 'react-native-svg'
import { checkPage, closePhoto, cropPhoto, openPhoto } from '../lib/billScanner'
import type { Photo } from '../lib/compressImage'
import { isProperShape, PROBLEM_TEXT, WHOLE_PHOTO, type Corners, type NewPhoto, type PhotoProblem } from '../lib/photoCheck'
import { colors, ring } from '../lib/theme'
import { IconAlertTriangle, IconCamera, IconCheck, IconClose } from './icons'
import { T } from './T'
import { PrimaryButton, Tap } from './ui'

const CORNER_NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left']
// As on the web: after this many photos of the bill that can't be read, it can be sent anyway.
const RETAKES_BEFORE_ANYWAY = 2
const HANDLE = 48
const GOOD = '#5BD68A'
const BAD = '#F2A93B'

/**
 * Same as the web app's frontend/src/components/PhotoReview.tsx: the photo just taken, before it goes
 * on the bill, cropped to the page's edges by itself (the corners can be dragged) and checked. One
 * that can't be read stops here: it has to be retaken. A clear photo from Google's scanner, cropped
 * and confirmed there already, goes straight on.
 */
export function PhotoReview({
  photo,
  title = 'Check the photo',
  retakeLabel,
  onRetake,
  onUse,
  onCancel,
}: {
  photo: NewPhoto
  title?: string
  retakeLabel: string
  /** Opens the camera (or gallery) again; the new photo arrives as `photo`. */
  onRetake: () => void
  /** `unclear`: used although the check found it hard to read. */
  onUse: (photo: Photo, unclear: boolean) => void
  onCancel: () => void
}) {
  const insets = useSafeAreaInsets()
  const [opened, setOpened] = useState<{ uri: string; width: number; height: number; found: Corners | null } | null>(null)
  const [corners, setCorners] = useState<Corners>(WHOLE_PHOTO)
  const [checking, setChecking] = useState(true)
  const [problem, setProblem] = useState<PhotoProblem | null>(null)
  const [saving, setSaving] = useState(false)
  // How many photos in a row couldn't be read.
  const [failures, setFailures] = useState(0)
  const failedUri = useRef<string | null>(null)
  const usedUri = useRef<string | null>(null)
  const [room, setRoom] = useState({ width: 0, height: 0 })
  const use = useRef(onUse)
  useEffect(() => {
    use.current = onUse
  }, [onUse])
  useEffect(() => closePhoto, [])

  // A new photo: find the page in it, then check that part.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      setOpened(null)
      setProblem(null)
      setChecking(true)
      try {
        const { width, height, found } = await openPhoto(photo.uri)
        if (cancelled) return
        const page = photo.scanned ? null : found
        setCorners(page ?? WHOLE_PHOTO)
        setOpened({ uri: photo.uri, width, height, found: page })
      } catch {
        // It can't be opened here: it goes on the bill as it is, as before.
        if (!cancelled) use.current(photo, false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [photo])

  // Checked again a moment after the corners stop moving.
  useEffect(() => {
    if (!opened || opened.uri !== photo.uri) return
    let cancelled = false
    const timer = setTimeout(
      () =>
        void (async () => {
          setChecking(true)
          const found = isProperShape(corners) ? await checkPage(photo.uri, corners).catch(() => null) : null
          if (cancelled) return
          if (!found && photo.scanned && corners === WHOLE_PHOTO && usedUri.current !== photo.uri) {
            usedUri.current = photo.uri
            use.current(photo, false)
            return
          }
          setProblem(found)
          setChecking(false)
          if (found && failedUri.current !== photo.uri) {
            failedUri.current = photo.uri
            setFailures((n) => n + 1)
          }
        })(),
      150,
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [opened, photo, corners])

  const ratio = opened ? opened.width / opened.height : 1
  const stageWidth = Math.min(room.width, room.height * ratio)
  const stageHeight = ratio > 0 ? stageWidth / ratio : 0

  const drag = useRef<{ x: number; y: number; from: { x: number; y: number } } | null>(null)
  const [active, setActive] = useState<number | null>(null)

  function startDrag(e: GestureResponderEvent, corner: number) {
    drag.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, from: corners[corner] }
    setActive(corner)
  }
  function moveDrag(e: GestureResponderEvent, corner: number) {
    const d = drag.current
    if (!d || saving || stageWidth === 0) return
    const clamp = (v: number) => Math.min(1, Math.max(0, v))
    const to = {
      x: clamp(d.from.x + (e.nativeEvent.pageX - d.x) / stageWidth),
      y: clamp(d.from.y + (e.nativeEvent.pageY - d.y) / stageHeight),
    }
    const next = corners.map((p, i) => (i === corner ? to : p)) as Corners
    if (isProperShape(next)) setCorners(next)
  }
  function endDrag() {
    drag.current = null
    setActive(null)
  }

  async function accept(unclear: boolean) {
    if (!opened || saving) return
    setSaving(true)
    const cropped = await cropPhoto(photo, corners).catch(() => photo)
    onUse(cropped, unclear)
    setSaving(false)
  }

  const whole = corners.every((p, i) => p.x === WHOLE_PHOTO[i].x && p.y === WHOLE_PHOTO[i].y)
  const ready = !!opened && !checking
  const outline = corners.map((p) => `${p.x * stageWidth},${p.y * stageHeight}`)
  const lineColor = problem ? BAD : GOOD

  return (
    <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onCancel}>
      <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.header}>
          <Tap onPress={onCancel} accessibilityLabel="Cancel" style={styles.close}>
            <IconClose size={18} stroke={colors.white} />
          </Tap>
          <T size={17} weight={600} color={colors.white}>
            {title}
          </T>
          <Tap
            onPress={() => opened && setCorners(whole && opened.found ? opened.found : WHOLE_PHOTO)}
            disabled={!opened || (whole && !opened.found)}
            style={[styles.crop, (!opened || (whole && !opened.found)) && { opacity: 0 }]}
          >
            <T size={13.5} weight={600} color={colors.white}>
              {whole ? 'Crop' : 'No crop'}
            </T>
          </Tap>
        </View>

        <View style={styles.stageWrap}>
          <View
            style={styles.room}
            onLayout={(e) => setRoom({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
          >
            {opened && stageWidth > 0 ? (
              <View style={{ width: stageWidth, height: stageHeight }}>
                <Image
                  source={{ uri: opened.uri }}
                  style={StyleSheet.absoluteFill}
                  contentFit="fill"
                  accessibilityLabel="The photo of the bill"
                />
                <Svg width={stageWidth} height={stageHeight} style={StyleSheet.absoluteFill} pointerEvents="none">
                  <Path
                    d={`M0 0H${stageWidth}V${stageHeight}H0Z M${outline.join('L')}Z`}
                    fillRule="evenodd"
                    fill="rgba(0,0,0,0.55)"
                  />
                  <Polygon points={outline.join(' ')} fill="none" stroke={lineColor} strokeWidth={2.5} />
                </Svg>
                {corners.map((p, i) => (
                  <View
                    key={CORNER_NAMES[i]}
                    accessible
                    accessibilityLabel={`${CORNER_NAMES[i]} corner: drag to move`}
                    onStartShouldSetResponder={() => !saving}
                    onResponderTerminationRequest={() => false}
                    onResponderGrant={(e) => startDrag(e, i)}
                    onResponderMove={(e) => moveDrag(e, i)}
                    onResponderRelease={endDrag}
                    onResponderTerminate={endDrag}
                    style={[styles.handle, { left: p.x * stageWidth - HANDLE / 2, top: p.y * stageHeight - HANDLE / 2 }]}
                  >
                    <View style={[styles.dot, { borderColor: problem ? BAD : '#2E9E5E' }, active === i && styles.dotActive]} />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.footer}>
          <View style={styles.message} accessibilityLiveRegion="assertive">
            {!ready ? (
              <T size={14.5} color="rgba(255,255,255,0.75)">
                Checking the photo…
              </T>
            ) : problem ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ marginTop: 2 }}>
                  <IconAlertTriangle size={20} stroke={BAD} strokeWidth={2.3} />
                </View>
                <View style={{ flexShrink: 1 }}>
                  <T size={17} weight={600} lh={1.375} color={colors.white}>
                    {PROBLEM_TEXT[problem].title}
                  </T>
                  <T size={14} lh={1.375} color="rgba(255,255,255,0.75)" style={{ marginTop: 2 }}>
                    {PROBLEM_TEXT[problem].tip}
                  </T>
                </View>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <IconCheck size={16} stroke={GOOD} strokeWidth={2.6} />
                <T size={14.5} color="rgba(255,255,255,0.8)" style={{ flexShrink: 1 }}>
                  {opened.found || !whole ? 'Clear photo. Drag a corner if the crop is off.' : 'Clear photo. Drag the corners to the edges of the bill.'}
                </T>
              </View>
            )}
          </View>
          {ready && problem ? (
            <View style={{ gap: 8 }}>
              <PrimaryButton onPress={onRetake} style={{ paddingVertical: 16 }}>
                <IconCamera size={18} stroke={colors.white} />
                <T size={16} weight={600} color={colors.white}>
                  {retakeLabel}
                </T>
              </PrimaryButton>
              {failures > RETAKES_BEFORE_ANYWAY ? (
                <Tap onPress={() => void accept(true)} disabled={saving} style={styles.anyway}>
                  <T size={14.5} weight={600} color="rgba(255,255,255,0.85)">
                    {saving ? 'One moment…' : 'The bill itself is unclear, use it anyway'}
                  </T>
                </Tap>
              ) : null}
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Tap onPress={onRetake} style={styles.retake}>
                <T size={15} weight={600} color={colors.white}>
                  {retakeLabel === 'Retake photo' ? 'Retake' : 'Choose another'}
                </T>
              </Tap>
              <PrimaryButton onPress={() => void accept(false)} disabled={!ready || saving} style={{ flex: 1.6, paddingVertical: 16 }}>
                <T size={16} weight={600} color={colors.white}>
                  {saving ? 'One moment…' : 'Use photo'}
                </T>
              </PrimaryButton>
            </View>
          )}
        </View>
      </View>
    </Modal>
  )
}

const onDark = { backgroundColor: 'rgba(255,255,255,0.12)', ...ring(1, 'rgba(255,255,255,0.2)') }

const styles = StyleSheet.create({
  // Dark in both themes, like the photo viewer.
  screen: { flex: 1, backgroundColor: '#0a0a0b' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', ...onDark },
  crop: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', ...onDark },
  stageWrap: { flex: 1, paddingHorizontal: 24, paddingVertical: 16 },
  room: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  handle: { position: 'absolute', width: HANDLE, height: HANDLE, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 3, backgroundColor: '#FFFFFF' },
  dotActive: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.4)' },
  footer: { paddingHorizontal: 16, paddingTop: 12 },
  message: { minHeight: 52, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  anyway: { paddingVertical: 12, borderRadius: 999, alignItems: 'center', ...ring(1, 'rgba(255,255,255,0.25)') },
  retake: { flex: 1, paddingVertical: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center', ...onDark },
})
