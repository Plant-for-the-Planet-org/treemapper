import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { useObject } from '@realm/react'
import { useToast } from 'react-native-toast-notifications'
import Header from 'src/components/common/Header'
import PatrolMap from 'src/components/patrol/PatrolMap'
import PatrolPhotoViewer from 'src/components/patrol/PatrolPhotoViewer'
import GarminStreamModal from 'src/components/map/GarminStreamModal'
import GarminDeviceIcon from 'assets/images/svg/GarminDeviceIcon.svg'
import { isGarminAvailable, USABLE_QUALITY } from 'src/garmin'
import { usePatrolGarmin } from 'src/patrol/PatrolGarmin'
import i18next from 'src/locales'
import { RealmSchema } from 'src/types/enum/db.enum'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { Colors, Typography } from 'src/utils/constants'
import useSiteGrids from 'src/hooks/useSiteGrids'
import { findCell } from 'src/utils/helpers/siteGrid'
import { durationSeconds, endPatrol, formatDistance, formatDuration, toPatrolData } from 'src/patrol/patrolStore'
import { isPatrolTrackingRunning, reconcilePatrolTracking, recordFinalFix, stopPatrolTracking } from 'src/patrol/patrolTracking'

const ActivePatrolView = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const route = useRoute<RouteProp<RootStackParamList, 'ActivePatrol'>>()
  const toast = useToast()
  const patrolId = route.params.patrolId
  const patrol: any = useObject(RealmSchema.Patrol, patrolId)

  // The clock ticks locally; the track only moves when a batch of fixes lands.
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  // A reboot or an OS kill can stop the service while the patrol is still
  // ACTIVE. Restart it whenever this screen comes into view.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false
      ;(async () => {
        const wasRunning = await isPatrolTrackingRunning()
        const r = await reconcilePatrolTracking()
        if (cancelled) return
        if (!r.ok) toast.show(i18next.t('label.patrol_start_failed'), { type: 'danger' })
        else if (!wasRunning) toast.show(i18next.t('label.patrol_tracking_stopped'))
      })()
      return () => {
        cancelled = true
      }
    }, [toast]),
  )

  const points = useMemo(
    () => (patrol ? patrol.points.map((p: any) => ({ lat: p.lat, lon: p.lon, t: p.t, acc: p.acc })) : []),
    // Realm mutates in place; the length is what changes when the task appends.
    [patrol, patrol?.points.length],
  )
  const photos = useMemo(
    () => (patrol ? toPatrolData(patrol).photos : []),
    [patrol, patrol?.photos.length],
  )

  const [openPhotoId, setOpenPhotoId] = useState<string | null>(null)

  // Kept above the navigator, so it goes on when this screen closes.
  const garmin = usePatrolGarmin()
  const [showGarmin, setShowGarmin] = useState(false)
  const garminLive = garmin.active && garmin.state.healthy && garmin.state.quality >= USABLE_QUALITY
  const openGarmin = () => {
    if (!garmin.active) garmin.start()
    setShowGarmin(true)
  }
  const closeGarmin = () => {
    setShowGarmin(false)
    // Closed on a dead end: nothing is connected, so nothing should look like it.
    if (garmin.state.phase === 'blocked' && !garmin.state.point) garmin.stop()
  }
  const disconnectGarmin = () => {
    setShowGarmin(false)
    garmin.stop()
  }

  // Ended elsewhere (logout, or a second instance of this screen): show the
  // finished patrol instead of an empty screen.
  const ended = !!patrol && patrol.status !== 'ACTIVE'
  useEffect(() => {
    if (ended) navigation.replace('PatrolDetail', { patrolId })
  }, [ended, navigation, patrolId])

  // Above the early return: hooks must run in the same order every render.
  const gridSites = useSiteGrids()

  if (!patrol || ended) return null

  const last = points.length ? points[points.length - 1] : null
  // "You are in D4", from the latest tracked point. Works offline.
  const gridHit = last ? findCell(gridSites, last.lon, last.lat, patrol?.site_id || null) : null
  const gridCell = gridHit?.inSite ? gridHit.label : null
  const sinceLast = last ? Math.round((now - last.t) / 1000) : null

  const confirmEnd = () => {
    Alert.alert(i18next.t('label.patrol_end_title'), i18next.t('label.patrol_end_body'), [
      { text: i18next.t('label.patrol_cancel'), style: 'cancel' },
      {
        text: i18next.t('label.patrol_end_confirm'),
        style: 'destructive',
        onPress: async () => {
          await recordFinalFix()
          await stopPatrolTracking()
          endPatrol(patrolId)
          // Saved on the phone only. The details offer the upload.
          navigation.replace('PatrolDetail', { patrolId })
        },
      },
    ])
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header label={i18next.t('label.patrol')} />
      <View style={styles.mapWrap}>
        <PatrolMap points={points} photos={photos} live onPhotoPress={setOpenPhotoId} />
        {isGarminAvailable() && (
          <TouchableOpacity
            style={[styles.garminButton, garmin.active && styles.garminButtonOn]}
            onPress={openGarmin}
            accessibilityRole="button"
            accessibilityLabel={i18next.t('label.patrol_garmin_connect')}
            accessibilityState={{ selected: garmin.active }}>
            <GarminDeviceIcon width={22} height={22} fill={garminLive ? Colors.NEW_PRIMARY : Colors.DARK_TEXT} />
          </TouchableOpacity>
        )}
        <View style={styles.banner}>
          <View style={styles.liveDot} />
          <Text style={styles.bannerText}>
            {last
              ? i18next.t('label.patrol_last_point', { time: formatDuration(Math.max(0, sinceLast ?? 0)) })
              : i18next.t('label.patrol_waiting_gps')}
          </Text>
        </View>
        {gridCell && (
          <View style={[styles.banner, styles.gridBanner]}>
            <Text style={styles.gridText}>{i18next.t('label.site_grid_you_are_in', { cell: gridCell })}</Text>
          </View>
        )}
      </View>
      <View style={styles.sheet}>
        <View style={styles.stats}>
          <Stat value={formatDuration(durationSeconds(patrol, now))} label={i18next.t('label.patrol_time')} />
          <Stat value={formatDistance(patrol.distance_m)} label={i18next.t('label.patrol_distance')} />
          <Stat
            value={garminLive ? 'Garmin' : last && last.acc > 0 ? `±${Math.round(last.acc)} m` : '-'}
            label={i18next.t('label.patrol_gps')}
          />
          <Stat
            value={String(photos.length)}
            label={i18next.t('label.patrol_photos')}
            // The newest one first: that is the photo just taken.
            onPress={photos.length ? () => setOpenPhotoId(photos[photos.length - 1].photo_id) : undefined}
          />
        </View>
        <Text style={styles.hint}>
          {i18next.t(
            !garmin.active
              ? 'label.patrol_recording_hint'
              : garminLive
                ? 'label.patrol_garmin_on'
                : 'label.patrol_garmin_waiting',
          )}
        </Text>
        <View style={styles.actions}>
          <Pressable
            style={[styles.action, styles.secondary]}
            onPress={() => navigation.navigate('PatrolPhoto', { patrolId })}>
            <Text style={styles.secondaryText}>{i18next.t('label.patrol_photo')}</Text>
          </Pressable>
          <Pressable style={[styles.action, styles.danger]} onPress={confirmEnd}>
            <Text style={styles.dangerText}>{i18next.t('label.patrol_end')}</Text>
          </Pressable>
        </View>
      </View>
      <GarminStreamModal
        visible={showGarmin}
        state={garmin.state}
        onClose={closeGarmin}
        onUsePoint={closeGarmin}
        onRetry={garmin.retry}
        onRetune={garmin.retune}
        onInstallWatchApp={garmin.installWatchApp}
        onChooseDevice={garmin.chooseDevice}
        onDisconnect={disconnectGarmin}
      />
      <PatrolPhotoViewer photos={photos} photoId={openPhotoId} onClose={() => setOpenPhotoId(null)} />
    </SafeAreaView>
  )
}

const Stat = ({ value, label, onPress }: { value: string; label: string; onPress?: () => void }) => (
  <Pressable style={styles.stat} onPress={onPress} disabled={!onPress} hitSlop={8}>
    <Text style={[styles.statValue, onPress && styles.statLink]}>{value}</Text>
    <Text style={[styles.statLabel, onPress && styles.statLink]}>{label}</Text>
  </Pressable>
)

export default ActivePatrolView

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.WHITE },
  mapWrap: { flex: 1 },
  banner: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.WHITE,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  gridBanner: { top: 52, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FCD34D' },
  gridText: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_14, color: '#92400e' },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.BACKDROP_RED },
  bannerText: { fontFamily: Typography.FONT_FAMILY_SEMI_BOLD, fontSize: Typography.FONT_SIZE_12, color: Colors.DARK_TEXT },
  sheet: {
    padding: 16,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderTopColor: Colors.GRAY_LIGHT,
    backgroundColor: Colors.WHITE,
  },
  stats: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_18, color: Colors.DARK_TEXT },
  statLabel: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_12, color: Colors.TEXT_LIGHT },
  statLink: { color: Colors.NEW_PRIMARY },
  // Under the satellite button of PatrolMap.
  garminButton: {
    position: 'absolute',
    top: 60,
    right: 12,
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.WHITE,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  garminButtonOn: { borderWidth: 2, borderColor: Colors.NEW_PRIMARY },
  hint: {
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_12,
    color: Colors.TEXT_LIGHT,
    textAlign: 'center',
    marginVertical: 12,
  },
  actions: { flexDirection: 'row', gap: 12 },
  action: { flex: 1, height: 50, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  secondary: { borderWidth: 1, borderColor: Colors.NEW_PRIMARY, backgroundColor: Colors.WHITE },
  secondaryText: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_16, color: Colors.NEW_PRIMARY },
  danger: { backgroundColor: Colors.BACKDROP_RED },
  dangerText: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_16, color: Colors.WHITE },
})
