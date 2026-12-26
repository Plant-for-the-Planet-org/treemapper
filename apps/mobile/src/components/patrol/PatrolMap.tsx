import React, { useEffect, useMemo, useRef } from 'react'
import { StyleSheet, TouchableOpacity, View } from 'react-native'
import { Camera, CameraRef, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native'
import AccurateUserLocation from 'src/components/map/AccurateUserLocation'
import { Colors } from 'src/utils/constants'
import { useDispatch, useSelector } from 'react-redux'
import { RootState } from 'src/store'
import { updateMainMapView } from 'src/store/slice/displayMapSlice'
import SatelliteLayer from 'assets/mapStyle/satelliteView'
import SatelliteIcon from 'assets/images/svg/SatelliteIcon.svg'
import SatelliteIconOn from 'assets/images/svg/SatelliteIconOn.svg'
import SiteGridSource from 'src/components/map/SiteGridSource'
import useSiteGrids from 'src/hooks/useSiteGrids'
import { findCell } from 'src/utils/helpers/siteGrid'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')

interface Props {
  points: Array<{ lat: number; lon: number }>
  photos: Array<{ photo_id: string; lat: number; lon: number }>
  /** Live mode follows the user. Review mode fits the whole track once. */
  live: boolean
  onPhotoPress?: (photoId: string) => void
}

const PHOTO_COLOR = '#2F80ED'

/**
 * The walked track, its start point and the photo pins, drawn as GeoJSON
 * layers rather than <Marker> views: a long patrol can carry hundreds of
 * photos and thousands of points, and native layers stay smooth where a view
 * per pin does not.
 */
const PatrolMap = ({ points, photos, live, onPhotoPress }: Props) => {
  const cameraRef = useRef<CameraRef>(null)
  const fitted = useRef(false)
  // Site grid under the track, following the home map's show/hide setting.
  const gridSites = useSiteGrids()
  const showSiteGrid = useSelector((state: RootState) => state.appState.showSiteGrid !== false)
  // Same setting as every other map, so the choice carries across screens.
  const dispatch = useDispatch()
  const isSatellite = useSelector((state: RootState) => state.displayMapState.mainMapView === 'SATELLITE')
  const toggleSatellite = () => dispatch(updateMainMapView(isSatellite ? 'VECTOR' : 'SATELLITE'))
  const lastPoint = points.length ? points[points.length - 1] : null
  const currentCell = useMemo(() => {
    if (!live || !lastPoint) return null
    const hit = findCell(gridSites, lastPoint.lon, lastPoint.lat)
    return hit?.inSite ? { siteUid: hit.siteUid, label: hit.label } : null
  }, [live, gridSites, lastPoint?.lon, lastPoint?.lat])

  const track = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features:
        points.length >= 2
          ? [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: { type: 'LineString' as const, coordinates: points.map((p) => [p.lon, p.lat]) },
              },
            ]
          : [],
    }),
    [points],
  )

  const pins = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: [
        ...(points.length
          ? [
              {
                type: 'Feature' as const,
                properties: { kind: 'start' },
                geometry: { type: 'Point' as const, coordinates: [points[0].lon, points[0].lat] },
              },
            ]
          : []),
        ...photos
          .filter((p) => p.lat || p.lon)
          .map((p) => ({
            type: 'Feature' as const,
            properties: { kind: 'photo', id: p.photo_id },
            geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
          })),
      ],
    }),
    [points, photos],
  )

  useEffect(() => {
    if (live || fitted.current || !cameraRef.current) return
    const coords = [...points.map((p) => [p.lon, p.lat]), ...photos.filter((p) => p.lat || p.lon).map((p) => [p.lon, p.lat])]
    if (!coords.length) return
    const lons = coords.map((c) => c[0])
    const lats = coords.map((c) => c[1])
    const bounds: [number, number, number, number] = [
      Math.min(...lons),
      Math.min(...lats),
      Math.max(...lons),
      Math.max(...lats),
    ]
    // A single point has no extent; give it ~200 m so the map does not zoom to
    // the maximum.
    if (bounds[0] === bounds[2] && bounds[1] === bounds[3]) {
      bounds[0] -= 0.001
      bounds[1] -= 0.001
      bounds[2] += 0.001
      bounds[3] += 0.001
    }
    fitted.current = true
    cameraRef.current.fitBounds(bounds, { padding: { top: 40, right: 40, bottom: 40, left: 40 }, duration: 600 })
  }, [live, points, photos])

  const initial = points.length ? points[points.length - 1] : null

  return (
    <View style={styles.container}>
      <Map style={styles.map} logo={false} attribution={false} mapStyle={isSatellite ? SatelliteLayer : MapStyle}>
        <Camera
          ref={cameraRef}
          initialViewState={initial ? { center: [initial.lon, initial.lat], zoom: 16 } : undefined}
          trackUserLocation={live ? 'course' : undefined}
        />
        {live && <AccurateUserLocation minDisplacement={1} />}
        {showSiteGrid && <SiteGridSource sites={gridSites} current={currentCell} />}
        <GeoJSONSource id="patrol-track" data={track as any}>
          <Layer
            id="patrol-track-casing"
            type="line"
            style={{ lineColor: Colors.WHITE, lineWidth: 7, lineJoin: 'round', lineCap: 'round' }}
          />
          <Layer
            id="patrol-track-line"
            type="line"
            style={{ lineColor: Colors.NEW_PRIMARY, lineWidth: 4, lineJoin: 'round', lineCap: 'round' }}
          />
        </GeoJSONSource>
        <GeoJSONSource
          id="patrol-pins"
          data={pins as any}
          onPress={(e) => {
            const photo = e.nativeEvent.features.find((f) => f.properties?.kind === 'photo')
            if (photo) onPhotoPress?.(photo.properties?.id)
          }}>
          <Layer
            id="patrol-pins-circle"
            type="circle"
            style={{
              circleRadius: 7,
              circleColor: ['match', ['get', 'kind'], 'start', Colors.NEW_PRIMARY, PHOTO_COLOR] as any,
              circleStrokeColor: Colors.WHITE,
              circleStrokeWidth: 2,
            }}
          />
        </GeoJSONSource>
      </Map>
      <TouchableOpacity
        style={styles.layerButton}
        onPress={toggleSatellite}
        accessibilityRole="button"
        accessibilityLabel="Satellite view"
        accessibilityState={{ selected: isSatellite }}>
        {isSatellite ? <SatelliteIconOn width={25} height={25} /> : <SatelliteIcon width={25} height={25} />}
      </TouchableOpacity>
    </View>
  )
}

export default PatrolMap

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  map: { flex: 1 },
  layerButton: {
    position: 'absolute',
    top: 12,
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
})
