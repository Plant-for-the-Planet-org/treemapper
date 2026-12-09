import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { useRealm } from '@realm/react'
import { useSelector } from 'react-redux'
import { useToast } from 'react-native-toast-notifications'
import { Camera, CameraRef, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native'
import Header from 'src/components/common/Header'
import AccurateUserLocation from 'src/components/map/AccurateUserLocation'
import SatelliteIconWrapper from 'src/components/map/SatelliteIconWrapper'
import PatrolButton from 'src/components/patrol/PatrolButton'
import { areaDetailLine, areaStatusLine } from 'src/components/offlineMap/OfflineAreaCard'
import SatelliteLayer from 'assets/mapStyle/satelliteView'
import i18next from 'src/locales'
import { RootState } from 'src/store'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { Colors, Typography } from 'src/utils/constants'
import {
  continueOfflineArea,
  deleteOfflineArea,
  loadOfflineAreas,
  useOfflineAreas,
} from 'src/offlineMap/offlineAreaStore'
import { confirmDeleteArea } from 'src/offlineMap/confirmDelete'
import { areaOfBounds, formatArea } from 'src/offlineMap/tiles'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')

/**
 * One saved area: where it is, how big, and whether it is ready. Mostly here
 * so someone can check, before leaving signal behind, that the box really
 * covers the ground they will walk.
 */
const OfflineAreaView = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const route = useRoute<RouteProp<RootStackParamList, 'OfflineArea'>>()
  const realm = useRealm()
  const toast = useToast()
  const mainMapView = useSelector((s: RootState) => s.displayMapState.mainMapView)
  const { loaded, areas } = useOfflineAreas()
  const area = areas.find((a) => a.id === route.params.areaId)
  const cameraRef = useRef<CameraRef>(null)
  const [panelHeight, setPanelHeight] = useState(0)

  // Opened from a fresh start (or the list was never loaded): read the packs.
  useEffect(() => {
    if (!loaded) loadOfflineAreas(realm)
  }, [loaded, realm])

  // The area vanished (deleted here or elsewhere): nothing to show.
  useEffect(() => {
    if (loaded && !area) navigation.goBack()
  }, [loaded, area, navigation])

  const outline = useMemo(() => {
    if (!area) return null
    const [w, s, e, n] = area.bounds
    return {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
    } as GeoJSON.Feature
  }, [area])

  const framed = useRef(false)
  useEffect(() => {
    if (!area || !panelHeight || framed.current) return
    framed.current = true
    cameraRef.current?.fitBounds(area.bounds, {
      padding: { top: 40, left: 32, right: 32, bottom: panelHeight + 40 },
      duration: 0,
    })
  }, [area, panelHeight])

  if (!area || !outline) return <SafeAreaView style={styles.container} />

  const isSatellite = mainMapView === 'SATELLITE'
  const inProgress = area.state === 'downloading' || area.state === 'waiting'

  const onDelete = () =>
    confirmDeleteArea(area, async () => {
      const ok = await deleteOfflineArea(area.id)
      if (!ok) toast.show(i18next.t('label.offline_delete_failed'), { type: 'danger' })
    })

  const onContinue = async () => {
    const result = await continueOfflineArea(area.id)
    if (result === 'offline') toast.show(i18next.t('label.offline_continue_offline'))
    else if (result === 'failed') toast.show(i18next.t('label.offline_continue_failed'), { type: 'danger' })
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <Header label={area.meta.name} />
      <View style={styles.body}>
        <Map
          style={StyleSheet.absoluteFill}
          logo={false}
          attribution={false}
          compass={false}
          mapStyle={isSatellite ? SatelliteLayer : MapStyle}>
          <Camera ref={cameraRef} initialViewState={{ bounds: area.bounds }} />
          <GeoJSONSource id="offline-area" data={outline}>
            <Layer
              id="offline-area-fill"
              type="fill"
              paint={{ 'fill-color': Colors.NEW_PRIMARY, 'fill-opacity': 0.08 }}
            />
            <Layer
              id="offline-area-line"
              type="line"
              paint={{
                'line-color': isSatellite ? Colors.WHITE : Colors.NEW_PRIMARY,
                'line-width': 3,
                'line-dasharray': [2, 1],
              }}
            />
          </GeoJSONSource>
          <AccurateUserLocation minDisplacement={1} />
        </Map>

        {panelHeight > 0 && <SatelliteIconWrapper bottom={panelHeight + 14} />}

        <View style={styles.panel} onLayout={(e) => setPanelHeight(e.nativeEvent.layout.height)}>
          <Text
            style={[
              styles.status,
              area.state === 'complete' && styles.statusDone,
              area.state === 'waiting' && styles.statusWaiting,
            ]}>
            {areaStatusLine(area)}
          </Text>
          {inProgress && (
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.max(3, area.percentage)}%` }]} />
            </View>
          )}
          <Text style={styles.muted}>
            {[
              areaDetailLine(area),
              formatArea(areaOfBounds(area.bounds)),
              i18next.t('label.offline_saved_on', { date: new Date(area.meta.createdAt).toLocaleDateString() }),
            ].join(' · ')}
          </Text>
          <Text style={styles.hint}>{i18next.t('label.offline_area_outline_hint')}</Text>

          {area.state === 'stopped' && (
            <PatrolButton label={i18next.t('label.offline_continue')} onPress={onContinue} style={styles.button} />
          )}
          <Pressable
            onPress={onDelete}
            style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}>
            <Text style={styles.deleteText}>
              {i18next.t(inProgress || area.state === 'stopped' ? 'label.offline_cancel_download' : 'label.offline_delete_area')}
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  )
}

export default OfflineAreaView

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.WHITE },
  body: { flex: 1 },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Colors.WHITE,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 10,
  },
  status: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_16, color: Colors.DARK_TEXT },
  statusDone: { color: Colors.NEW_PRIMARY },
  statusWaiting: { color: Colors.WARNING },
  track: { height: 6, borderRadius: 3, backgroundColor: Colors.GRAY_LIGHT, marginTop: 10, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: Colors.NEW_PRIMARY },
  muted: {
    marginTop: 8,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_13,
    color: Colors.TEXT_COLOR,
  },
  hint: {
    marginTop: 4,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_12,
    color: Colors.TEXT_LIGHT,
  },
  button: { marginTop: 14 },
  deleteButton: {
    marginTop: 12,
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.BACKDROP_RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteText: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_14, color: Colors.BACKDROP_RED },
  pressed: { opacity: 0.7 },
})
