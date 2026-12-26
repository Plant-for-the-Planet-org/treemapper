import React, { useMemo, useRef, useState } from 'react'
import {
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { useObject } from '@realm/react'
import Header from 'src/components/common/Header'
import PatrolMap from 'src/components/patrol/PatrolMap'
import PatrolSyncBadge from 'src/components/patrol/PatrolSyncBadge'
import PatrolButton from 'src/components/patrol/PatrolButton'
import PatrolPhotoViewer from 'src/components/patrol/PatrolPhotoViewer'
import usePatrolUpload from 'src/patrol/usePatrolUpload'
import i18next from 'src/locales'
import { RealmSchema } from 'src/types/enum/db.enum'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { Colors, Typography } from 'src/utils/constants'
import {
  deletePatrol,
  durationSeconds,
  formatDateTime,
  formatDistance,
  formatDuration,
  sharePatrolGeoJSON,
  toPatrolData,
  updatePatrolNotes,
} from 'src/patrol/patrolStore'
import { updateFilePath } from 'src/utils/helpers/fileSystemHelper'
import useSiteGrids from 'src/hooks/useSiteGrids'
import { findCell } from 'src/utils/helpers/siteGrid'

const PatrolDetailView = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const route = useRoute<RouteProp<RootStackParamList, 'PatrolDetail'>>()
  const patrolId = route.params.patrolId
  const patrol: any = useObject(RealmSchema.Patrol, patrolId)
  const [notes, setNotes] = useState<string>(patrol?.notes ?? '')
  const [editing, setEditing] = useState(false)
  const [openPhotoId, setOpenPhotoId] = useState<string | null>(null)
  const { uploadingIds, uploadOne } = usePatrolUpload()
  const uploading = uploadingIds.includes(patrolId)
  const scrollRef = useRef<ScrollView>(null)
  const notesY = useRef(0)

  const data = useMemo(
    () => (patrol ? toPatrolData(patrol) : null),
    [patrol, patrol?.sync_status, patrol?.sync_error, patrol?.photos.length],
  )

  // Above the early return: hooks must run in the same order every render.
  const gridSites = useSiteGrids()

  if (!patrol || !data) return null

  // Grid cell a photo was taken in, e.g. "D4". Prefers the patrol's own site
  // so overlapping grids do not mix. Null without a fix or outside every grid.
  const photoCell = (ph: { lat: number; lon: number }) => {
    if (!ph.lat && !ph.lon) return null
    const hit = findCell(gridSites, ph.lon, ph.lat, data.site_id || null)
    return hit?.inSite ? hit.label : null
  }

  const synced = data.sync_status === 'SYNCED'

  const share = async () => {
    try {
      await sharePatrolGeoJSON(data)
    } catch {
      // The user closed the share sheet.
    }
  }

  const confirmDelete = () => {
    Alert.alert(
      i18next.t('label.patrol_delete_title'),
      i18next.t(synced ? 'label.patrol_delete_body' : 'label.patrol_delete_unsynced_body'),
      [
        { text: i18next.t('label.patrol_cancel'), style: 'cancel' },
        {
          text: i18next.t('label.patrol_delete'),
          style: 'destructive',
          onPress: () => {
            navigation.goBack()
            // After leaving, so the screen never renders a deleted object.
            setTimeout(() => deletePatrol(patrolId), 300)
          },
        },
      ],
    )
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header label={i18next.t('label.patrol_details')} />
      {/* Android is edge-to-edge, so the window no longer shrinks for the keyboard on its own. */}
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>

          <View style={styles.map}>
            {data.points.length || data.photos.length ? (
              <PatrolMap points={data.points} photos={data.photos} live={false} onPhotoPress={setOpenPhotoId} />
            ) : (
              <Text style={styles.empty}>{i18next.t('label.patrol_too_few_points')}</Text>
            )}
          </View>

          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.title} numberOfLines={2}>
                {data.project_name}
                {data.site_name ? ` · ${data.site_name}` : ''}
              </Text>
              <PatrolSyncBadge status={data.sync_status} />
            </View>
            {data.sync_status === 'FAILED' && !!data.sync_error && <Text style={styles.error}>{data.sync_error}</Text>}
            <View style={styles.stats}>
              <Stat value={formatDuration(durationSeconds(data))} label={i18next.t('label.patrol_time')} />
              <Stat value={formatDistance(data.distance_m)} label={i18next.t('label.patrol_distance')} />
              <Stat value={String(data.points.length)} label={i18next.t('label.patrol_points')} />
              <Stat value={String(data.photos.length)} label={i18next.t('label.patrol_photos')} />
            </View>
            <Line label={i18next.t('label.patrol_started')} value={formatDateTime(data.started_at)} />
            <Line label={i18next.t('label.patrol_ended')} value={formatDateTime(data.ended_at)} />
          </View>

          <View style={styles.card} onLayout={(e) => (notesY.current = e.nativeEvent.layout.y)}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>{i18next.t('label.patrol_notes')}</Text>
              {/* A multiline field has no return-to-close, so give the keyboard a way out. */}
              {editing && (
                <Pressable onPress={Keyboard.dismiss} hitSlop={12}>
                  <Text style={styles.done}>{i18next.t('label.patrol_done')}</Text>
                </Pressable>
              )}
            </View>
            {synced ? (
              <Text style={styles.text}>{data.notes || '-'}</Text>
            ) : (
              <TextInput
                value={notes}
                onChangeText={(text) => {
                  setNotes(text)
                  // Saved as typed, so leaving the screen never loses a note.
                  updatePatrolNotes(patrolId, text)
                }}
                onFocus={() => {
                  setEditing(true)
                  // Wait for the keyboard to shrink the view, then bring the notes card up under the map.
                  setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, notesY.current - 12), animated: true }), 300)
                }}
                onBlur={() => setEditing(false)}
                placeholder={i18next.t('label.patrol_notes_placeholder')}
                placeholderTextColor={Colors.TEXT_LIGHT}
                style={styles.input}
                multiline
                // What is typed now would miss the upload that is running.
                editable={!uploading}
                maxLength={2000}
              />
            )}
          </View>

          {data.photos.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.label}>{i18next.t('label.patrol_photos')}</Text>
              {data.photos.map((ph) => (
                <Pressable
                  key={ph.photo_id}
                  style={styles.photoRow}
                  onPress={() => setOpenPhotoId(ph.photo_id)}
                  accessibilityRole="button"
                  accessibilityLabel={i18next.t('label.patrol_photo_open')}>
                  {/* The stored path goes stale when iOS moves the app container on an update. */}
                  <Image source={{ uri: updateFilePath(ph.local_uri) }} style={styles.thumb} />
                  <View style={styles.flex}>
                    <Text style={styles.text}>{ph.note || '-'}</Text>
                    <Text style={styles.muted}>
                      {formatDateTime(ph.taken_at)}
                      {photoCell(ph) ? ` · ${i18next.t('label.site_grid_cell')} ${photoCell(ph)}` : ''}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}

          {!synced && (
            <>
              <Text style={styles.hint}>{i18next.t('label.patrol_upload_hint')}</Text>
              <PatrolButton
                label={i18next.t(data.sync_status === 'FAILED' ? 'label.patrol_upload_retry' : 'label.patrol_upload')}
                onPress={() => {
                  Keyboard.dismiss()
                  void uploadOne(patrolId)
                }}
                loading={uploading}
                style={styles.upload}
              />
            </>
          )}
          <Pressable style={styles.outline} onPress={share}>
            <Text style={styles.outlineText}>{i18next.t('label.patrol_share_geojson')}</Text>
          </Pressable>
          <Pressable style={[styles.link, uploading && styles.off]} onPress={confirmDelete} disabled={uploading}>
            <Text style={styles.linkText}>{i18next.t('label.patrol_delete')}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
      <PatrolPhotoViewer
        photos={data.photos}
        photoId={openPhotoId}
        onClose={() => setOpenPhotoId(null)}
        cellOf={photoCell}
      />
    </SafeAreaView>
  )
}

const Stat = ({ value, label }: { value: string; label: string }) => (
  <View style={styles.stat}>
    <Text style={styles.statValue}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
)

const Line = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.line}>
    <Text style={styles.muted}>{label}</Text>
    <Text style={styles.text}>{value}</Text>
  </View>
)

export default PatrolDetailView

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.BACKDROP_COLOR },
  body: { padding: 16, paddingBottom: 48 },
  flex: { flex: 1 },
  map: {
    height: 260,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: Colors.GRAY_LIGHT,
    justifyContent: 'center',
  },
  empty: { textAlign: 'center', color: Colors.TEXT_LIGHT, fontFamily: Typography.FONT_FAMILY_REGULAR },
  card: {
    backgroundColor: Colors.WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.GRAY_LIGHT,
    padding: 16,
    marginTop: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1, fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_16, color: Colors.DARK_TEXT },
  error: { marginTop: 8, fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_12, color: '#B4372F' },
  stats: { flexDirection: 'row', marginVertical: 16 },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_16, color: Colors.DARK_TEXT },
  statLabel: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_12, color: Colors.TEXT_LIGHT },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  label: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_12,
    color: Colors.TEXT_LIGHT,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  done: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_14, color: Colors.NEW_PRIMARY },
  text: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_14, color: Colors.DARK_TEXT },
  muted: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_12, color: Colors.TEXT_LIGHT },
  input: {
    minHeight: 70,
    borderWidth: 1,
    borderColor: Colors.LIGHT_BORDER_COLOR,
    borderRadius: 10,
    padding: 10,
    textAlignVertical: 'top',
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_14,
    color: Colors.DARK_TEXT,
  },
  photoRow: { flexDirection: 'row', gap: 12, marginBottom: 10, alignItems: 'center' },
  thumb: { width: 64, height: 64, borderRadius: 8, backgroundColor: Colors.GRAY_LIGHT },
  hint: {
    marginTop: 20,
    textAlign: 'center',
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_12,
    color: Colors.TEXT_LIGHT,
  },
  outline: {
    height: 50,
    marginTop: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.NEW_PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.WHITE,
  },
  outlineText: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_16, color: Colors.NEW_PRIMARY },
  upload: { marginTop: 12 },
  off: { opacity: 0.4 },
  link: { alignItems: 'center', paddingVertical: 16 },
  linkText: { fontFamily: Typography.FONT_FAMILY_SEMI_BOLD, fontSize: Typography.FONT_SIZE_14, color: '#B4372F' },
})
