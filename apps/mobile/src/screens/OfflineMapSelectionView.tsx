import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LayoutChangeEvent, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { useObject, useRealm } from '@realm/react'
import { useSelector } from 'react-redux'
import { useToast } from 'react-native-toast-notifications'
import { useNetInfo } from '@react-native-community/netinfo'
import { Ionicons } from '@expo/vector-icons'
import { Paths } from 'expo-file-system'
import {
  Camera,
  CameraRef,
  GeoJSONSource,
  Layer,
  LngLatBounds,
  Map,
  MapRef,
} from '@maplibre/maplibre-react-native'
import Header from 'src/components/common/Header'
import AccurateUserLocation from 'src/components/map/AccurateUserLocation'
import SatelliteIconWrapper from 'src/components/map/SatelliteIconWrapper'
import PatrolButton from 'src/components/patrol/PatrolButton'
import GuideTarget from 'src/components/guide/GuideTarget'
import AreaFrame from 'src/components/offlineMap/AreaFrame'
import NameAreaModal from 'src/components/offlineMap/NameAreaModal'
import SatelliteLayer from 'assets/mapStyle/satelliteView'
import { GUIDE_FACTS, GUIDE_TARGETS } from 'src/guide/guides'
import { guideEvent } from 'src/guide/guideStore'
import i18next from 'src/locales'
import { getAreaName } from 'src/api/api.fetch'
import { RootState } from 'src/store'
import { RealmSchema } from 'src/types/enum/db.enum'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { Colors, Typography } from 'src/utils/constants'
import {
  DetailLevel,
  FrameRect,
  LARGE_DOWNLOAD_BYTES,
  estimateArea,
  formatArea,
  formatBytes,
  frameBounds,
  isValidBounds,
} from 'src/offlineMap/tiles'
import { siteAt, siteShapes } from 'src/offlineMap/sites'
import { createOfflineArea, removeLegacyArea } from 'src/offlineMap/offlineAreaStore'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')

const SIDE = 20
// Room above the box for the hint, which sits on the shaded part.
const TOP = 64
// Leave this much free space on the phone after a download.
const DISK_MARGIN_BYTES = 100 * 1024 * 1024

const readFreeSpace = (): number | null => {
  try {
    const free = Paths.availableDiskSpace
    return Number.isFinite(free) && free > 0 ? free : null
  } catch {
    return null
  }
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))])

const OfflineMapSelectionView = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const route = useRoute<RouteProp<RootStackParamList, 'OfflineMapSelection'>>()
  const params = route.params ?? {}
  const initialBounds = isValidBounds(params.bounds) ? params.bounds : null

  const realm = useRealm()
  const toast = useToast()
  const net = useNetInfo()

  const mainMapView = useSelector((s: RootState) => s.displayMapState.mainMapView)
  const userLocation = useSelector((s: RootState) => s.gpsState.user_location)
  const currentProject = useSelector((s: RootState) => s.projectState.currentProject)
  const selectedSite = useSelector((s: RootState) => s.projectState.projectSite)
  const project: any = useObject(RealmSchema.Projects, currentProject.projectId || '__none__')
  const sites = useMemo(() => siteShapes(project?.sites), [project])

  const hasLocation = !!userLocation && (userLocation[0] !== 0 || userLocation[1] !== 0)
  // Opened with no area to show: start on the site picked on the home map,
  // which is where most people are about to work.
  const startSite = !initialBounds ? sites.find((s) => s.id === selectedSite.siteId) : undefined

  const mapRef = useRef<MapRef>(null)
  const cameraRef = useRef<CameraRef>(null)
  const [mapReady, setMapReady] = useState(false)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [panelHeight, setPanelHeight] = useState(0)
  const [visible, setVisible] = useState<LngLatBounds | null>(null)
  const [detail, setDetail] = useState<DetailLevel>('standard')
  const [chipSiteId, setChipSiteId] = useState<string | null>(startSite?.id ?? null)
  const [freeSpace] = useState(readFreeSpace)

  // Bounds and name are fixed when Download is tapped, so the map moving
  // behind the dialog cannot change what gets saved.
  const [pending, setPending] = useState<{ bounds: LngLatBounds; siteName?: string } | null>(null)
  const [suggestedName, setSuggestedName] = useState('')
  const [saving, setSaving] = useState(false)

  const frame: FrameRect | null = useMemo(() => {
    if (!size.width || !size.height || !panelHeight) return null
    const bottom = size.height - panelHeight - SIDE
    const top = bottom - TOP > 120 ? TOP : SIDE
    if (bottom - top < 60) return null
    return { left: SIDE, top, right: size.width - SIDE, bottom }
  }, [size, panelHeight])

  const bounds = useMemo(
    () => (visible && frame ? frameBounds(visible, size, frame) : null),
    [visible, frame, size],
  )
  const estimate = useMemo(() => (bounds ? estimateArea(bounds, detail) : null), [bounds, detail])
  const standardFits = useMemo(
    () => (bounds && detail === 'high' ? !estimateArea(bounds, 'standard').tooLarge : false),
    [bounds, detail],
  )

  const chipSite = sites.find((s) => s.id === chipSiteId)
  const siteInFrame = useMemo(() => {
    if (chipSite) return chipSite
    if (!bounds) return undefined
    return siteAt(sites, [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2])
  }, [chipSite, bounds, sites])

  const fitTo = useCallback(
    (target: LngLatBounds, duration: number) => {
      if (!frame) return
      cameraRef.current?.fitBounds(target, {
        padding: {
          top: frame.top + 12,
          left: frame.left + 12,
          right: size.width - frame.right + 12,
          bottom: size.height - frame.bottom + 12,
        },
        duration,
      })
    },
    [frame, size],
  )

  // Frame the starting area once the map and the panel have both been laid
  // out, since the padding depends on both.
  const framed = useRef(false)
  useEffect(() => {
    if (!mapReady || !frame || framed.current) return
    framed.current = true
    const target = initialBounds ?? startSite?.bounds
    if (target) fitTo(target, 0)
  }, [mapReady, frame, fitTo, initialBounds, startSite])

  const onMapLoaded = async () => {
    setMapReady(true)
    try {
      const b = await mapRef.current?.getBounds()
      if (b && isValidBounds(b)) setVisible(b)
    } catch {
      // The first region change fills it in.
    }
  }

  const locateMe = () => {
    if (!hasLocation) {
      toast.show(i18next.t('label.offline_no_location'))
      return
    }
    setChipSiteId(null)
    cameraRef.current?.easeTo({ center: [userLocation[0], userLocation[1]], zoom: 15, duration: 600 })
  }

  const pickSite = (id: string) => {
    const site = sites.find((s) => s.id === id)
    if (!site) return
    setChipSiteId(id)
    fitTo(site.bounds, 600)
  }

  // What stops a download, most important first.
  const offline = net.isConnected === false
  const tooLarge = !!estimate?.tooLarge
  const noSpace = !!estimate && freeSpace !== null && estimate.bytes + DISK_MARGIN_BYTES > freeSpace
  const blocker = offline
    ? i18next.t('label.offline_no_signal')
    : tooLarge
      ? i18next.t(standardFits ? 'label.offline_too_large_high' : 'label.offline_too_large')
      : noSpace
        ? i18next.t('label.offline_no_space', { free: formatBytes(freeSpace ?? 0) })
        : null
  const sizeNote =
    !estimate || blocker
      ? null
      : net.type === 'cellular'
        ? i18next.t('label.offline_mobile_data', { size: formatBytes(estimate.bytes) })
        : estimate.bytes > LARGE_DOWNLOAD_BYTES
          ? i18next.t('label.offline_large_download')
          : null

  // The live estimate uses straight-line math on the visible bounds. For the
  // area actually saved, ask the map itself where the frame's corners are.
  const exactFrameBounds = async (): Promise<LngLatBounds | null> => {
    if (!frame || !mapRef.current) return null
    try {
      const [west, north] = await mapRef.current.unproject([frame.left, frame.top])
      const [east, south] = await mapRef.current.unproject([frame.right, frame.bottom])
      const b: LngLatBounds = [west, south, east, north]
      // Across the antimeridian west > east; the math handles that case.
      return isValidBounds(b) && west < east ? b : null
    } catch {
      return null
    }
  }

  const startDownload = async () => {
    if (!bounds || blocker) return
    const saveBounds = (await exactFrameBounds()) ?? bounds
    if (estimateArea(saveBounds, detail).tooLarge) return
    const siteName = siteInFrame?.name
    setPending({ bounds: saveBounds, siteName })
    setSuggestedName(params.name || siteName || '')
    if (!params.name && !siteName) {
      // A place name makes a better default than a date. Best effort, and it
      // only fills the field if the person has not typed yet.
      const center = [(saveBounds[0] + saveBounds[2]) / 2, (saveBounds[1] + saveBounds[3]) / 2]
      withTimeout(getAreaName(center), 4000)
        .then((result: any) => {
          const place = result?.response?.features?.[0]?.text || result?.response?.features?.[0]?.place_name
          if (typeof place === 'string' && place.trim()) setSuggestedName(place.trim())
        })
        .catch(() => {})
    }
  }

  const fallbackName = i18next.t('label.offline_default_name', {
    date: new Date().toLocaleDateString(),
  })

  const confirm = async (name: string) => {
    if (!pending) return
    setSaving(true)
    const result = await createOfflineArea({
      name,
      bounds: pending.bounds,
      detail,
      siteName: pending.siteName,
      projectId: currentProject.projectId || undefined,
    })
    setSaving(false)
    if (!result.ok) {
      const key =
        result.reason === 'offline'
          ? 'label.offline_no_signal'
          : result.reason === 'unavailable'
            ? 'label.offline_error_unavailable'
            : 'label.offline_error_failed'
      toast.show(i18next.t(key), { type: 'danger' })
      return
    }
    if (params.legacyId) {
      await removeLegacyArea(realm, params.legacyId)
    }
    setPending(null)
    // Ends the offline map walkthrough; its done card points at the list.
    guideEvent(GUIDE_FACTS.OFFLINE_AREA_SAVED)
    toast.show(i18next.t('label.offline_started', { name }), { type: 'success' })
    navigation.goBack()
  }

  const siteData = useMemo(
    () => ({ type: 'FeatureCollection', features: sites.map((s) => s.feature) }) as GeoJSON.FeatureCollection,
    [sites],
  )
  const isSatellite = mainMapView === 'SATELLITE'

  const onContainerLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setSize({ width, height })
  }

  const summary = estimate
    ? i18next.t('label.offline_estimate', { size: formatBytes(estimate.bytes), area: formatArea(estimate.areaKm2) })
    : ''

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <Header label={i18next.t('label.offline_select_title')} />
      <View style={styles.body} onLayout={onContainerLayout}>
        <GuideTarget id={GUIDE_TARGETS.OFFLINE_MAP} style={StyleSheet.absoluteFill}>
          <Map
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            logo={false}
            attribution={false}
            compass={false}
            // The box is turned into coordinates with straight-line math,
            // which only holds while the map is north-up and flat.
            touchRotate={false}
            touchPitch={false}
            mapStyle={isSatellite ? SatelliteLayer : MapStyle}
            onDidFinishLoadingMap={onMapLoaded}
            onRegionDidChange={(e) => {
              const { bounds: b, userInteraction } = e.nativeEvent
              if (isValidBounds(b)) setVisible(b)
              if (userInteraction) setChipSiteId(null)
            }}>
            <Camera
              ref={cameraRef}
              initialViewState={
                initialBounds ?? startSite
                  ? { bounds: (initialBounds ?? startSite!.bounds) as LngLatBounds }
                  : hasLocation
                    ? { center: [userLocation[0], userLocation[1]], zoom: 15 }
                    : { zoom: 2 }
              }
            />
            {sites.length > 0 && (
              <GeoJSONSource id="offline-sites" data={siteData}>
                <Layer
                  id="offline-sites-fill"
                  type="fill"
                  filter={['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]]}
                  paint={{ 'fill-color': Colors.NEW_PRIMARY, 'fill-opacity': 0.12 }}
                />
                <Layer
                  id="offline-sites-line"
                  type="line"
                  paint={{ 'line-color': isSatellite ? Colors.WHITE : Colors.NEW_PRIMARY, 'line-width': 2 }}
                />
              </GeoJSONSource>
            )}
            <AccurateUserLocation minDisplacement={1} />
          </Map>
        </GuideTarget>

        {frame && <AreaFrame width={size.width} height={size.height} frame={frame} />}

        <View style={styles.hint} pointerEvents="none">
          <Text style={styles.hintText}>{i18next.t('label.offline_frame_hint')}</Text>
        </View>

        {panelHeight > 0 && (
          <>
            <Pressable
              style={[styles.roundButton, { bottom: panelHeight + 64 }]}
              onPress={locateMe}
              accessibilityLabel={i18next.t('label.offline_locate_me')}>
              <Ionicons name="locate" size={22} color={Colors.DARK_TEXT} />
            </Pressable>
            <SatelliteIconWrapper bottom={panelHeight + 14} />
          </>
        )}

        <View style={styles.panel} onLayout={(e) => setPanelHeight(e.nativeEvent.layout.height)}>
          {sites.length > 0 && (
            <>
              <Text style={styles.label}>{i18next.t('label.offline_frame_site')}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}
                keyboardShouldPersistTaps="handled">
                {sites.map((s) => (
                  <Pressable
                    key={s.id}
                    onPress={() => pickSite(s.id)}
                    style={[styles.chip, chipSiteId === s.id && styles.chipSelected]}>
                    <Text
                      style={[styles.chipText, chipSiteId === s.id && styles.chipTextSelected]}
                      numberOfLines={1}>
                      {s.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          )}

          <Text style={[styles.label, sites.length > 0 && styles.spaced]}>
            {i18next.t('label.offline_detail')}
          </Text>
          <View style={styles.segment}>
            {(['standard', 'high'] as DetailLevel[]).map((level) => (
              <Pressable
                key={level}
                onPress={() => setDetail(level)}
                style={[styles.segmentItem, detail === level && styles.segmentItemSelected]}
                accessibilityRole="button"
                accessibilityState={{ selected: detail === level }}>
                <Text style={[styles.segmentText, detail === level && styles.segmentTextSelected]}>
                  {i18next.t(level === 'standard' ? 'label.offline_detail_standard_short' : 'label.offline_detail_high_short')}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.muted}>
            {i18next.t(detail === 'standard' ? 'label.offline_detail_standard_hint' : 'label.offline_detail_high_hint')}
          </Text>

          <View style={styles.estimateRow}>
            <Text style={styles.estimate}>{summary || ' '}</Text>
            {!!siteInFrame && (
              <Text style={styles.siteTag} numberOfLines={1}>
                {siteInFrame.name}
              </Text>
            )}
          </View>
          {/* A fixed two-line slot: the frame is sized from the panel, and the
              message depends on the frame, so a message that changed the
              panel's height could flip itself back and forth. */}
          <View style={styles.messageSlot}>
            <Text style={[blocker ? styles.blocker : styles.muted, styles.noMargin]} numberOfLines={2}>
              {blocker ?? sizeNote ?? i18next.t('label.offline_includes')}
            </Text>
          </View>

          <GuideTarget id={GUIDE_TARGETS.OFFLINE_SAVE} style={styles.button}>
            <PatrolButton
              label={i18next.t('label.offline_download')}
              onPress={startDownload}
              disabled={!bounds || !!blocker}
            />
          </GuideTarget>
        </View>
      </View>

      <NameAreaModal
        visible={pending !== null}
        suggestedName={suggestedName}
        fallbackName={fallbackName}
        summary={
          pending
            ? `${i18next.t('label.offline_estimate', {
                size: formatBytes(estimateArea(pending.bounds, detail).bytes),
                area: formatArea(estimateArea(pending.bounds, detail).areaKm2),
              })} · ${i18next.t(detail === 'standard' ? 'label.offline_detail_standard' : 'label.offline_detail_high')}`
            : ''
        }
        note={net.type === 'cellular' ? i18next.t('label.offline_mobile_data_short') : null}
        saving={saving}
        onCancel={() => setPending(null)}
        onConfirm={confirm}
      />
    </SafeAreaView>
  )
}

export default OfflineMapSelectionView

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.WHITE },
  body: { flex: 1 },
  hint: {
    position: 'absolute',
    top: 16,
    left: SIDE,
    right: SIDE,
    alignItems: 'center',
  },
  hintText: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    color: Colors.WHITE,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_13,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    overflow: 'hidden',
    textAlign: 'center',
  },
  roundButton: {
    position: 'absolute',
    right: '9%',
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Colors.WHITE,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 10,
  },
  label: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_12,
    color: Colors.TEXT_LIGHT,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  spaced: { marginTop: 10 },
  chips: { gap: 8, paddingVertical: 8 },
  chip: {
    maxWidth: 200,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.LIGHT_BORDER_COLOR,
    backgroundColor: Colors.WHITE,
  },
  chipSelected: { borderColor: Colors.NEW_PRIMARY, backgroundColor: Colors.LIGHT_PRIMARY },
  chipText: { fontFamily: Typography.FONT_FAMILY_SEMI_BOLD, fontSize: Typography.FONT_SIZE_14, color: Colors.TEXT_COLOR },
  chipTextSelected: { color: Colors.NEW_PRIMARY },
  segment: {
    flexDirection: 'row',
    marginTop: 8,
    borderRadius: 10,
    backgroundColor: Colors.GRAY_LIGHT,
    padding: 3,
  },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8 },
  segmentItemSelected: {
    backgroundColor: Colors.WHITE,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  segmentText: { fontFamily: Typography.FONT_FAMILY_SEMI_BOLD, fontSize: Typography.FONT_SIZE_14, color: Colors.TEXT_COLOR },
  segmentTextSelected: { color: Colors.NEW_PRIMARY },
  muted: {
    marginTop: 6,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_13,
    color: Colors.TEXT_COLOR,
  },
  estimateRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 8 },
  estimate: {
    fontFamily: Typography.FONT_FAMILY_BOLD,
    fontSize: Typography.FONT_SIZE_16,
    color: Colors.DARK_TEXT,
  },
  siteTag: {
    flexShrink: 1,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_12,
    color: Colors.NEW_PRIMARY,
    backgroundColor: Colors.LIGHT_PRIMARY,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
  noMargin: { marginTop: 0 },
  messageSlot: { marginTop: 6, minHeight: Typography.FONT_SIZE_13 * 2.9, justifyContent: 'flex-start' },
  blocker: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_13,
    color: Colors.BACKDROP_RED,
  },
  button: { marginTop: 10 },
})
