import { requireOptionalNativeModule } from 'expo'
import * as ImagePicker from 'expo-image-picker'
import type { Photo } from './compressImage'
import { WHOLE_PHOTO, type Corners, type NewPhoto, type PhotoProblem } from './photoCheck'

// Taking, cropping and checking bill photos on the phone (modules/bill-scanner, Android only).

interface NativePhoto {
  uri: string
  width: number
  height: number
}

interface BillScannerModule {
  isReadyAsync(): Promise<boolean>
  scanAsync(pages: number): Promise<NativePhoto[]>
  openAsync(uri: string): Promise<{ width: number; height: number; corners: number[] | null }>
  checkAsync(uri: string, corners: number[]): Promise<PhotoProblem | null>
  cropAsync(uri: string, corners: number[]): Promise<NativePhoto>
  closeAsync(): Promise<void>
}

const native = requireOptionalNativeModule<BillScannerModule>('BillScanner')

/** Has Google download its scanner now, if this phone doesn't have it yet, so it's there on site. */
export function prepareScanner() {
  void native?.isReadyAsync().catch(() => {})
}

export class CameraOffError extends Error {}

/**
 * Photographs a bill: with Google's document scanner, which finds the page, takes the photo and
 * crops it by itself; or with the phone's camera app when the scanner isn't there. Returns no
 * photos when the supervisor goes back.
 */
export async function photographBill(limit: number): Promise<NewPhoto[]> {
  if (native && (await native.isReadyAsync().catch(() => false))) {
    try {
      const pages = await native.scanAsync(limit)
      return pages.map((page) => ({ ...page, scanned: true }))
    } catch {
      // This phone can't run it: the camera app instead.
    }
  }
  const permission = await ImagePicker.requestCameraPermissionsAsync()
  if (!permission.granted) throw new CameraOffError()
  return photosFrom(await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 }))
}

export function photosFrom(result: ImagePicker.ImagePickerResult): NewPhoto[] {
  if (result.canceled) return []
  return result.assets.map(({ uri, width, height, fileName }) => ({ uri, width, height, fileName: fileName ?? null }))
}

const flat = (corners: Corners) => corners.flatMap((p) => [p.x, p.y])

/** Opens a photo and looks for the page in it (null when it can't be told where). */
export async function openPhoto(uri: string): Promise<{ width: number; height: number; found: Corners | null }> {
  if (!native) throw new Error('No photo check on this phone')
  const { width, height, corners } = await native.openAsync(uri)
  const found = corners ? (WHOLE_PHOTO.map((_, i) => ({ x: corners[i * 2], y: corners[i * 2 + 1] })) as Corners) : null
  return { width, height, found }
}

/** What's wrong with the page inside the corners, or null when it can be read. */
export async function checkPage(uri: string, corners: Corners) {
  return native ? native.checkAsync(uri, flat(corners)) : null
}

/** Crops to the corners and straightens the page. The whole photo is returned as it is. */
export async function cropPhoto(photo: Photo, corners: Corners): Promise<Photo> {
  if (!native || corners.every((p, i) => Math.hypot(p.x - WHOLE_PHOTO[i].x, p.y - WHOLE_PHOTO[i].y) < 0.01)) return photo
  return { ...(await native.cropAsync(photo.uri, flat(corners))), fileName: photo.fileName ?? null }
}

/** Lets go of the photo opened last. */
export function closePhoto() {
  void native?.closeAsync().catch(() => {})
}
