import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import React, { useEffect, useRef, useState } from 'react'
import { SafeAreaView } from 'react-native-safe-area-context'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { StatusBar } from 'expo-status-bar'
import { Map, Camera, CameraRef, MapRef, Marker, GeoJSONSource, Layer } from '@maplibre/maplibre-react-native'
import AccurateUserLocation from 'src/components/map/AccurateUserLocation'
import { useSelector } from 'react-redux'

import Header from 'src/components/common/Header'
import CustomButton from 'src/components/common/CustomButton'
import GpsAccuracyTile from 'src/components/map/GpsAccuracyTile'
import InfoModal from 'src/components/common/InfoModal'
import LocationPermissionModal from 'src/components/map/LocationPermissionModal'
import { RootStackParamList } from 'src/types/type/navigation.type'
import store, { RootState } from 'src/store'
import { Colors, Typography } from 'src/utils/constants'
import { SCALE_20 } from 'src/utils/constants/spacing'
import useInterventionManagement from 'src/hooks/realm/useInterventionManagement'
import { GarminPoint } from 'src/garmin'
import { recordGarminFixMetaData } from 'src/utils/helpers/interventionHelper/garminMetaData'
import useLocationPermission from 'src/hooks/useLocationPermission'
import { useObject } from '@realm/react'
import { RealmSchema } from 'src/types/enum/db.enum'
import { SampleTree } from 'src/types/interface/slice.interface'
import getUserLocation from 'src/utils/helpers/getUserLocation'
import { roundAccuracy } from 'src/gps/provenance'
import PinAccuracyBar, { PinSource } from 'src/components/map/PinAccuracyBar'
import AveragePositionModal from 'src/components/map/AveragePositionModal'
import { AveragedPosition } from 'src/gps/averaging'
import getDistanceBetween, { formatDistance } from 'src/utils/helpers/getDistanceBetween'
import { useToast } from 'react-native-toast-notifications'
import SatelliteIconWrapper from 'src/components/map/SatelliteIconWrapper'
import GarminGpsButton from 'src/components/map/GarminGpsButton'
import SatelliteLayer from 'assets/mapStyle/satelliteView'
import MapPin from 'assets/images/svg/MapPin.svg'
import UserLocationIcon from 'assets/images/svg/UserLocationIcon.svg'
import UndoIcon from 'assets/images/svg/UndoIcon.svg'
import useWaterCheck from 'src/hooks/useWaterCheck'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')

const PlannedTreeLocationView = () => {
  const route = useRoute<RouteProp<RootStackParamList, 'PlannedTreeLocation'>>()
  const { interventionId, treeId } = route.params
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const toast = useToast()

  const tree = useObject<SampleTree>(RealmSchema.TreeDetail, treeId)
  const currentUserLocation = useSelector((state: RootState) => state.gpsState.user_location)
  const mainMapView = useSelector((state: RootState) => state.displayMapState.mainMapView)
  const { updatePlannedTreeLocation, addInterventionMetadataEntry } =
    useInterventionManagement()
  // track: this screen used to take one reading on open and none after, so the
  // header tile showed whatever an earlier screen had left in the store, and a
  // recentred pin sat on a single unconverged reading.
  const { userCurrentLocation } = useLocationPermission({ track: true })

  const [showInfoModal, setShowInfoModal] = useState(false)
  const [selectedCoordinate, setSelectedCoordinate] = useState<[number, number] | null>(null)
  const cameraRef = useRef<CameraRef>(null)
  const mapRef = useRef<MapRef>(null)
  const water = useWaterCheck(mapRef)
  const seeded = useRef(false)
  // The pin's location when the screen opened. Lets "Undo" snap back to it after
  // a stray tap, without re-reading Realm.
  const initialCoordinate = useRef<[number, number] | null>(null)
  // Frame both points once, the first time we have a fix; after that the camera
  // is left alone so passive GPS ticks don't keep yanking it.
  const framed = useRef(false)
  // Set true once the user pans/zooms the map themselves -> stop auto-framing.
  const userPanned = useRef(false)

  // How the pin got where it is, decided whenever it moves and saved with it.
  // Only a point the phone measured ('gps', 'average') carries an accuracy: a
  // tap or a Garmin fix saves none, because the phone's figure would put a
  // radius on a position it never saw (and Connect IQ has no metre figure to
  // use instead: it reports a five-step quality enum, recorded in the
  // intervention's private metadata by handleGarminFix). 'planned' is the
  // tree's own saved spot, untouched, so its stored accuracy is kept.
  type PlannedPin = { source: PinSource | 'planned'; accuracy: number | null; readings?: number }
  const [pinInfo, setPinInfo] = useState<PlannedPin>({ source: 'planned', accuracy: null })
  const initialPinInfo = useRef<PlannedPin>({ source: 'planned', accuracy: null })
  const [showAverage, setShowAverage] = useState(false)

  // Only a pin the user moved. The planned spot was chosen earlier, and a
  // warning about it the moment the screen opens would be noise.
  useEffect(() => {
    water.checkPin(pinInfo.source === 'planned' ? null : selectedCoordinate)
  }, [selectedCoordinate, pinInfo])

  // The current reading, or null if it is too old to describe this spot.
  const liveAccuracy = () => {
    const { accuracy, isStale } = getUserLocation()
    return isStale ? null : roundAccuracy(accuracy)
  }

  const userCoord: [number, number] | null =
    currentUserLocation && currentUserLocation[0] !== 0
      ? [currentUserLocation[0], currentUserLocation[1]]
      : null

  const distanceLabel =
    selectedCoordinate && userCoord
      ? formatDistance(getDistanceBetween(userCoord, selectedCoordinate))
      : null

  const sameCoord = (a: [number, number], b: [number, number]) =>
    Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6

  // Keep both the pin and the user in view. Falls back to centering on whichever
  // point exists (e.g. before the first GPS fix, or once they coincide).
  const frameBoth = (marker: [number, number] | null, user: [number, number] | null) => {
    if (!cameraRef.current) {
      return
    }
    if (marker && user && !sameCoord(marker, user)) {
      const lngs = [marker[0], user[0]]
      const lats = [marker[1], user[1]]
      cameraRef.current.fitBounds(
        [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)],
        { padding: { top: 90, right: 70, bottom: 150, left: 70 }, duration: 800 },
      )
      return
    }
    const single = marker ?? user
    if (single) {
      cameraRef.current.easeTo({ center: [...single], zoom: 16, duration: 800 })
    }
  }

  // Pull a fix on open so the distance + framing have data. This never moves the
  // pin -- it only feeds the user dot and the camera.
  useEffect(() => {
    userCurrentLocation()
  }, [])

  // Seed the pin ONCE at the tree's planned (geoJSON) spot. Fall back to the
  // device only when the tree has no saved location yet. The planned spot wins
  // on load; after seeding, only an explicit tap / recenter moves the pin.
  useEffect(() => {
    if (seeded.current || !tree) {
      return
    }
    if (!(tree.latitude === 0 && tree.longitude === 0)) {
      const coord: [number, number] = [tree.longitude, tree.latitude]
      setSelectedCoordinate(coord)
      initialCoordinate.current = coord
      seeded.current = true
    } else if (userCoord) {
      setSelectedCoordinate(userCoord)
      initialCoordinate.current = userCoord
      initialPinInfo.current = { source: 'gps', accuracy: liveAccuracy() }
      setPinInfo(initialPinInfo.current)
      seeded.current = true
    }
  }, [tree, currentUserLocation])

  // Frame the pin + user together the first time we have both, unless the user
  // has already started moving the map. Passive ticks after this are ignored.
  useEffect(() => {
    if (framed.current || userPanned.current || !selectedCoordinate) {
      return
    }
    framed.current = true
    const timer = setTimeout(() => frameBoth(selectedCoordinate, userCoord), 350)
    return () => clearTimeout(timer)
  }, [selectedCoordinate, currentUserLocation])

  const handleMapPress = (event: { nativeEvent?: { lngLat?: [number, number] } }) => {
    const coords = event?.nativeEvent?.lngLat
    if (!coords || coords.length < 2 || coords[0] === 0) {
      return
    }
    // A tap is precise placement -- move the pin but do not yank the camera.
    setPinInfo({ source: 'map', accuracy: null })
    setSelectedCoordinate(coords)
    toast.show('Tree location updated')
  }

  // Snap the pin back to where it was when the screen opened, undoing any taps
  // or recenters. Reframes so both points are visible again.
  const undoLocation = () => {
    if (!initialCoordinate.current) {
      return
    }
    const coord = initialCoordinate.current
    setPinInfo(initialPinInfo.current)
    setSelectedCoordinate(coord)
    frameBoth(coord, userCoord)
    toast.show('Location reset')
  }

  // Recenter button: snap the pin to a fresh device fix and reframe. This is the
  // explicit "use my location" action -- the only GPS path that moves the pin.
  const recenterToDevice = async () => {
    userPanned.current = false
    await userCurrentLocation()
    const loc = store.getState().gpsState.user_location
    if (loc && loc[0] !== 0) {
      const coord: [number, number] = [loc[0], loc[1]]
      setPinInfo({ source: 'gps', accuracy: liveAccuracy() })
      setSelectedCoordinate(coord)
      frameBoth(coord, coord)
    }
  }

  // A Garmin fix is an explicit placement, same as the recenter button, so it
  // moves the pin and reframes. The toast says where it came from, because
  // after this the coordinate is indistinguishable from a tapped one.
  const handleGarminFix = (
    coords: [number, number],
    point: GarminPoint,
    deviceName: string | null,
  ) => {
    userPanned.current = false
    setPinInfo({ source: 'garmin', accuracy: null })
    setSelectedCoordinate(coords)
    frameBoth(coords, userCoord)
    toast.show(
      deviceName
        ? `Tree location set from ${deviceName}`
        : 'Tree location set from your Garmin',
    )
    // Not awaited: the pin is placed and the person is ready to confirm.
    void recordGarminFixMetaData(
      interventionId,
      point,
      deviceName,
      addInterventionMetadataEntry,
    )
  }

  // Stand still at the tree and let the phone average: the same sheet as the
  // tree screen, and like the recenter button an explicit "use my location".
  const handleUseAverage = (result: AveragedPosition) => {
    setShowAverage(false)
    userPanned.current = false
    setPinInfo({ source: 'average', accuracy: roundAccuracy(result.accuracy), readings: result.readings })
    setSelectedCoordinate(result.coords)
    frameBoth(result.coords, userCoord)
  }

  const confirmLocation = async () => {
    if (!selectedCoordinate || selectedCoordinate[0] === 0) {
      toast.show('Please tap the tree location on the map')
      return
    }
    // The accuracy of the reading the pin was placed on, not of the GPS at the
    // moment of saving: see pinInfo.
    const accuracy = pinInfo.source === 'planned'
      ? undefined
      : pinInfo.source === 'gps' || pinInfo.source === 'average' ? pinInfo.accuracy : null
    await updatePlannedTreeLocation(interventionId, treeId, selectedCoordinate[0], selectedCoordinate[1], accuracy)
    navigation.goBack()
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar style={mainMapView === 'SATELLITE' ? 'light' : 'dark'} />
      <Header
        label="Select Location"
        rightComponent={<GpsAccuracyTile showModalInfo={setShowInfoModal} />}
      />
      <View style={styles.mapWrapper}>
        <Map
          style={styles.map}
          ref={mapRef}
          logo={false}
          attribution={false}
          onPress={handleMapPress}
          onRegionDidChange={(e) => {
            if (e?.nativeEvent?.userInteraction) {
              userPanned.current = true
            }
            water.retry()
          }}
          onDidFinishRenderingMapFully={water.retry}
          mapStyle={mainMapView === 'SATELLITE' ? SatelliteLayer : MapStyle}>
          <Camera ref={cameraRef} maxZoom={18} />
          <AccurateUserLocation minDisplacement={1} />
          {selectedCoordinate && userCoord && (
            <GeoJSONSource
              id="walkLine"
              data={{
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: [userCoord, selectedCoordinate] },
              }}>
              <Layer
                id="walkLineLayer"
                type="line"
                style={{ lineColor: Colors.NEW_PRIMARY, lineWidth: 3, lineDasharray: [2, 2], lineOpacity: 0.9 }}
              />
            </GeoJSONSource>
          )}
          {selectedCoordinate && (
            <Marker lngLat={selectedCoordinate} anchor="bottom">
              <MapPin fill={water.isWater ? Colors.LIGHT_RED : Colors.NEW_PRIMARY} />
            </Marker>
          )}
        </Map>
        {distanceLabel && (
          <View style={styles.distancePill}>
            <Text style={styles.distanceText}>{distanceLabel}</Text>
          </View>
        )}
        <SatelliteIconWrapper low />
        <GarminGpsButton
          onFix={handleGarminFix}
          origin={userCoord ?? null}
          bottom={240}
        />
        <TouchableOpacity style={styles.undoBtn} onPress={undoLocation}>
          <UndoIcon width={SCALE_20} height={SCALE_20} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.recenterBtn} onPress={recenterToDevice}>
          <UserLocationIcon width={SCALE_20} height={SCALE_20} />
        </TouchableOpacity>
        {/* Up top, under the distance pill: the bottom right is taken by the
            recenter and undo buttons. */}
        <PinAccuracyBar
          source={pinInfo.source}
          accuracy={pinInfo.accuracy}
          readings={pinInfo.readings}
          onAverage={() => setShowAverage(true)}
          style={styles.pinBar}
        />
      </View>
      <CustomButton
        label="Save Location"
        containerStyle={styles.btnContainer}
        pressHandler={() => water.confirmPin(confirmLocation)}
        disable={!selectedCoordinate}
      />
      <InfoModal isVisible={showInfoModal} toggleModal={setShowInfoModal} />
      <AveragePositionModal
        visible={showAverage}
        onCancel={() => setShowAverage(false)}
        onUse={handleUseAverage}
      />
      <LocationPermissionModal />
    </SafeAreaView>
  )
}

export default PlannedTreeLocationView

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.WHITE,
  },
  mapWrapper: {
    flex: 1,
  },
  map: {
    flex: 1,
    alignSelf: 'stretch',
  },
  distancePill: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: Colors.WHITE,
    shadowColor: Colors.BLACK,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  distanceText: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_13,
    color: Colors.TEXT_COLOR,
  },
  recenterBtn: {
    position: 'absolute',
    right: '9%',
    bottom: 130,
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.WHITE,
    shadowColor: Colors.BLACK,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  undoBtn: {
    position: 'absolute',
    right: '9%',
    bottom: '38%',
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.WHITE,
    shadowColor: Colors.BLACK,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  btnContainer: {
    position: 'absolute',
    bottom: 30,
    width: '100%',
    height: 80,
  },
  pinBar: {
    position: 'absolute',
    top: 58,
  },
})
