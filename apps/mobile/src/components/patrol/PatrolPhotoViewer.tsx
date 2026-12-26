import React, { useState } from 'react'
import { FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import i18next from 'src/locales'
import { Colors, Typography } from 'src/utils/constants'
import { updateFilePath } from 'src/utils/helpers/fileSystemHelper'
import { formatDateTime, PatrolPhotoData } from 'src/patrol/patrolStore'

interface Props {
  photos: PatrolPhotoData[]
  /** The photo to open on, or null when closed. */
  photoId: string | null
  onClose: () => void
  /** Site grid cell of a photo, e.g. "D4". */
  cellOf?: (photo: PatrolPhotoData) => string | null
}

/** The photos of a patrol on the whole screen, with time and note. Swipe for the next one. */
const PatrolPhotoViewer = ({ photos, photoId, onClose, cellOf }: Props) => {
  const start = photoId ? photos.findIndex((p) => p.photo_id === photoId) : -1
  return (
    <Modal visible={start >= 0} transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      {/* Mounted per opening, so it always begins at the tapped photo. */}
      {start >= 0 && <Pages key={photoId} photos={photos} start={start} onClose={onClose} cellOf={cellOf} />}
    </Modal>
  )
}

const Pages = ({ photos, start, onClose, cellOf }: Omit<Props, 'photoId'> & { start: number }) => {
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [index, setIndex] = useState(start)
  const photo = photos[index]
  const cell = photo ? cellOf?.(photo) : null

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.top}>
        <Text style={styles.count}>
          {index + 1} / {photos.length}
        </Text>
        <Pressable
          onPress={onClose}
          hitSlop={12}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel={i18next.t('label.patrol_photo_close')}>
          <Ionicons name="close" size={26} color={Colors.WHITE} />
        </Pressable>
      </View>
      <FlatList
        style={styles.flex}
        data={photos}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(p) => p.photo_id}
        initialScrollIndex={start}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={(e) => {
          const next = Math.round(e.nativeEvent.contentOffset.x / width)
          setIndex(Math.min(photos.length - 1, Math.max(0, next)))
        }}
        renderItem={({ item }) => <Page uri={item.local_uri} width={width} />}
      />
      <View style={styles.bottom}>
        {!!photo && (
          <Text style={styles.time}>
            {formatDateTime(photo.taken_at)}
            {cell ? ` · ${i18next.t('label.site_grid_cell')} ${cell}` : ''}
          </Text>
        )}
        {!!photo?.note && (
          <ScrollView style={styles.noteBox}>
            <Text style={styles.note}>{photo.note}</Text>
          </ScrollView>
        )}
      </View>
    </View>
  )
}

const Page = ({ uri, width }: { uri: string; width: number }) => {
  const [missing, setMissing] = useState(false)
  return (
    <View style={[styles.page, { width }]}>
      {missing ? (
        <Text style={styles.note}>{i18next.t('label.patrol_photo_missing')}</Text>
      ) : (
        // The stored path goes stale when iOS moves the app container on an update.
        <Image
          source={{ uri: updateFilePath(uri) }}
          style={styles.image}
          resizeMode="contain"
          onError={() => setMissing(true)}
        />
      )}
    </View>
  )
}

export default PatrolPhotoViewer

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' },
  flex: { flex: 1 },
  top: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', right: 16 },
  count: { fontFamily: Typography.FONT_FAMILY_SEMI_BOLD, fontSize: Typography.FONT_SIZE_14, color: Colors.WHITE },
  page: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  bottom: { minHeight: 64, paddingHorizontal: 20, paddingVertical: 12 },
  time: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_12, color: Colors.GRAY_LIGHT },
  noteBox: { maxHeight: 120, marginTop: 4 },
  note: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_16, color: Colors.WHITE },
})
