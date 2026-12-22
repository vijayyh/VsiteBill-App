import * as ImagePicker from 'expo-image-picker'
import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { IconCamera, IconChevronRight, IconGallery } from '../../../../components/icons'
import { Frost, FrostBackdrop, FrostScope } from '../../../../components/Frost'
import { PhotoReview } from '../../../../components/PhotoReview'
import { ProjectHero } from '../../../../components/projects'
import { PageBackground, Screen } from '../../../../components/Screen'
import { T } from '../../../../components/T'
import { Tap } from '../../../../components/ui'
import { useApiGet } from '../../../../lib/api'
import { CameraOffError, photographBill, photosFrom } from '../../../../lib/billScanner'
import type { Photo } from '../../../../lib/compressImage'
import { deleteDraft, pickFor } from '../../../../lib/drafts'
import { newBillId } from '../../../../lib/offlineQueue'
import type { NewPhoto } from '../../../../lib/photoCheck'
import { useSession } from '../../../../lib/session'
import { accentShade, colors, edge, glass, glassStrong, line, navyGradient, radii, ring, surface } from '../../../../lib/theme'
import type { Project } from '../../../../lib/types'

// Same as the web app's "Add a bill" sheet (frontend/src/screens/supervisor/UploadOptions.tsx).
// "Take a photo" opens Google's document scanner (the phone's own camera app where there is none);
// "Choose from gallery" the system photo picker. The photo is then cropped and checked (PhotoReview).
export default function UploadOptions() {
  // draftId: the bill being retaken (from the form's Retake).
  const { projectId = '', draftId } = useLocalSearchParams<{ projectId: string; draftId?: string }>()
  const userId = useSession().user?.id ?? 0
  const insets = useSafeAreaInsets()
  const { data, error } = useApiGet<{ project: Project }>(`/api/projects/${projectId}`)
  const [problem, setProblem] = useState<string | null>(null)
  // The photo just taken: cropped and checked before it goes to the form.
  const [picked, setPicked] = useState<{ photo: NewPhoto; from: 'camera' | 'gallery' } | null>(null)

  if (error) return <Redirect href="/supervisor" />
  const project = data?.project
  const close = () => (router.canGoBack() ? router.back() : router.replace(`/supervisor/projects/${projectId}`))

  function openForm(photo: Photo, unclear: boolean) {
    setPicked(null)
    // Retaking: the new photo starts the bill again (until then the old one is kept).
    if (draftId) void deleteDraft(draftId).catch(() => {})
    router.push({
      pathname: '/supervisor/projects/[projectId]/details',
      params: {
        projectId,
        uri: photo.uri,
        width: String(photo.width),
        height: String(photo.height),
        fileName: photo.fileName ?? '',
        unclear: unclear ? '1' : '',
        draftId: newBillId(),
      },
    })
  }

  async function takePhoto() {
    setProblem(null)
    try {
      const [photo] = await pickFor({ projectId, userId }, () => photographBill(1))
      if (photo) setPicked({ photo, from: 'camera' })
    } catch (error) {
      setPicked(null) // the message is on the sheet
      setProblem(
        error instanceof CameraOffError
          ? 'Camera access is off. Allow it in the phone’s settings to photograph bills.'
          : "The camera didn't open. Try again.",
      )
    }
  }

  async function choosePhoto() {
    setProblem(null)
    const [photo] = photosFrom(
      await pickFor({ projectId, userId }, () => ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 })),
    )
    if (photo) setPicked({ photo, from: 'gallery' })
  }

  return (
    <Screen>
      {picked ? (
        <PhotoReview
          photo={picked.photo}
          retakeLabel={picked.from === 'camera' ? 'Retake photo' : 'Choose another photo'}
          onRetake={() => void (picked.from === 'camera' ? takePhoto() : choosePhoto())}
          onUse={openForm}
          onCancel={() => setPicked(null)}
        />
      ) : null}
      {/* The project screen, dimmed and slightly blurred behind the sheet. */}
      <FrostScope>
        <FrostBackdrop style={{ flex: 1 }}>
          <PageBackground />
          <View pointerEvents="none">
            <ProjectHero onBack={close} code={project?.code} name={project?.name} accent={project?.accent} />
          </View>
        </FrostBackdrop>
        <Pressable onPress={close} accessibilityLabel="Cancel" style={StyleSheet.absoluteFill}>
          <Frost blur={3} tint="rgba(30, 35, 32, 0.35)" />
        </Pressable>
      </FrostScope>

      <View style={[styles.sheetWrap, { paddingBottom: 12 + insets.bottom }]}>
        <View style={[glassStrong, styles.sheet]}>
          <View style={styles.handle} />
          <T size={20} weight={600}>
            Add a bill
          </T>
          <T size={13.5} color={colors.inkMuted} style={{ marginTop: 4, marginBottom: 20 }}>
            Photograph the bill{project ? ` for ${project.code}` : ''}{", or pick a photo you've already taken."}
          </T>

          <View style={{ gap: 10 }}>
            <Tap onPress={() => void takePhoto()} style={styles.camera}>
              <View style={styles.cameraIcon}>
                <IconCamera size={22} stroke={colors.white} />
              </View>
              <View style={{ flex: 1 }}>
                <T size={16} weight={600} color={colors.white}>
                  Take a photo
                </T>
                <T size={13} color="rgba(255,255,255,0.8)" style={{ marginTop: 1 }}>
                  {"Finds the bill's edges and crops it"}
                </T>
              </View>
              <IconChevronRight size={18} stroke={colors.white} />
            </Tap>

            <Tap onPress={() => void choosePhoto()} style={[glass, styles.gallery]}>
              <View style={styles.galleryIcon}>
                <IconGallery size={21} stroke={colors.accentInk} />
              </View>
              <View style={{ flex: 1 }}>
                <T size={16} weight={600}>
                  Choose from gallery
                </T>
                <T size={13} color={colors.inkMuted} style={{ marginTop: 1 }}>
                  Use a photo already on this phone
                </T>
              </View>
              <IconChevronRight size={18} stroke={colors.inkFaint} />
            </Tap>
          </View>

          {problem ? (
            <T size={13.5} weight={600} color={colors.warningText} style={{ marginTop: 12, textAlign: 'center' }}>
              {problem}
            </T>
          ) : null}

          <Tap onPress={close} style={{ marginTop: 12, paddingVertical: 12, alignItems: 'center' }}>
            <T size={15} weight={600} color={colors.inkMuted}>
              Cancel
            </T>
          </Tap>
        </View>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  sheetWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12 },
  sheet: { borderRadius: 28, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: line(0.15), alignSelf: 'center', marginBottom: 20 },
  camera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: radii.card,
    experimental_backgroundImage: navyGradient,
    boxShadow: `0px 12px 24px -14px ${accentShade(0.9)}`,
  },
  cameraIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.2)',
    ...ring(1, 'rgba(255,255,255,0.4)'),
    alignItems: 'center',
    justifyContent: 'center',
  },
  gallery: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: radii.card },
  galleryIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: surface(0.8),
    ...ring(1, edge(1)),
    alignItems: 'center',
    justifyContent: 'center',
  },
})
