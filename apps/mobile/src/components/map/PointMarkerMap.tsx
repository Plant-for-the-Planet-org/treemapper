import { StyleSheet, View } from 'react-native'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { RootState } from 'src/store'
import CustomButton from '../common/CustomButton'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { StackNavigationProp } from '@react-navigation/stack'
import { SampleTree } from 'src/types/interface/slice.interface'
import { v4 as uuid } from 'uuid'
import { makeInterventionGeoJson } from 'src/utils/helpers/interventionFormHelper'
import { updateSampleTreeCoordinates, updateSampleTreeLocationFix } from 'src/store/slice/sampleTreeSlice'
import MapShapeSource from './MapShapeSource'
import i18next from 'i18next'
import AlertModal from '../common/AlertModal'
import {
  isPointInPolygon,
  validateMarkerForSampleTree,
} from 'src/utils/helpers/turfHelpers'
import MapMarkers from './MapMarkers'
import useInterventionManagement from 'src/hooks/realm/useInterventionManagement'
import { GarminPoint } from 'src/garmin'
import { recordGarminFixMetaData } from 'src/utils/helpers/interventionHelper/garminMetaData'
import { useToast } from 'react-native-toast-notifications'
import getUserLocation from 'src/utils/helpers/getUserLocation'
import { errorHaptic } from 'src/utils/helpers/hapticFeedbackHelper'
import { setUpIntervention } from 'src/utils/helpers/formHelper/selectIntervention'
import { INTERVENTION_TYPE } from 'src/types/type/app.type'
import { Map, Camera, CameraRef, MapRef, Marker } from '@maplibre/maplibre-react-native'
import AccurateUserLocation from 'src/components/map/AccurateUserLocation'
import SatelliteIconWrapper from './SatelliteIconWrapper'
import SatelliteLayer from 'assets/mapStyle/satelliteView'
import MapZoomScale from './MapZoomScale'
import SiteMapSource from './SiteMapSource'
import MapPin from 'assets/images/svg/MapPin.svg'
import { Colors } from 'src/utils/constants'
import GuideTarget from 'src/components/guide/GuideTarget'
import { GUIDE_FACTS, GUIDE_TARGETS } from 'src/guide/guides'
import { useGuideSignal } from 'src/guide/guideStore'
import GarminGpsButton from './GarminGpsButton'
import { scaleSize } from 'src/utils/constants/mixins'
import useWaterCheck from 'src/hooks/useWaterCheck'
import PinAccuracyBar, { PinSource } from './PinAccuracyBar'
import AveragePositionModal from './AveragePositionModal'
import { AveragedPosition } from 'src/gps/averaging'
import { distanceMeters } from 'src/gps/geo'
import { FIX_MAX_AGE_MS, POOR_ACCURACY_M } from 'src/gps/constants'
import {
  ALL_LOCATION_META_LABELS,
  LocationProvenance,
  locationMetaEntries,
  roundAccuracy,
} from 'src/gps/provenance'
import { garminFixMetaEntries } from 'src/utils/helpers/interventionHelper/garminMetaData'


// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')

// The pin and how it got there. Only a pin on the phone's own reading ('gps')
// follows the GPS; anything the person chose stays where they put it.
interface Pin {
  // GeoJSON order: [longitude, latitude].
  coords: [number, number]
  source: PinSource
  // Metres. Set only when the phone measured this point ('gps', 'average').
  accuracy: number | null
  // When the reading under a 'gps' pin arrived, by this phone's clock.
  fixAt: number | null
  mocked: boolean
  readings?: number
  skipped?: number
  garmin?: { point: GarminPoint; deviceName: string | null }
}

// How long the pin may keep its best recent reading while newer, weaker ones
// arrive. GNSS accuracy wobbles from second to second, and a 25 m reading that
// lands after a 4 m one is not a better idea of where the tree is.
const PIN_HOLD_MS = 5000

// A following pin re-checks for water only after moving this far. The check can
// raise a modal, and the pin moves with every reading.
const WATER_RECHECK_M = 10

const shouldFollow = (prev: Pin, coords: [number, number], accuracy: number) => {
  if (prev.accuracy === null) return true
  // As good or better, with a metre of slack for jitter.
  if (accuracy <= prev.accuracy + 1) return true
  if (prev.fixAt === null || Date.now() - prev.fixAt > PIN_HOLD_MS) return true
  // Clearly somewhere else: the person moved, so the old reading is wrong
  // however tight it was.
  return distanceMeters(prev.coords[1], prev.coords[0], coords[1], coords[0]) > Math.max(prev.accuracy, accuracy)
}

interface Props {
  form_id: string
  interventionKey: INTERVENTION_TYPE
  tree_details: SampleTree[]
  siteId?: string
  // Bumped by the locate button in PointMarkerView. Any change means
  // "put me back on my own position": it is the only thing that moves the
  // camera once the first fix has landed, and it puts a tapped, averaged or
  // Garmin pin back on the GPS, where it follows again.
  recenterRequest?: number
}

const PointMarkerMap = (props: Props) => {
  const { tree_details, interventionKey, form_id, siteId, recenterRequest = 0 } = props
  const [geoJSON, setGeoJSON] = useState(null)
  const [alertModal, setAlertModal] = useState(false)
  const [outOfBoundary, setOutOfBoundary] = useState(false)
  // Covers the Realm write in onSelectLocation only. It used to track camera
  // movement instead, which is what left the button spinning forever: see the
  // note on the first-fix effect below.
  const [submitting, setSubmitting] = useState(false)
  const [pin, setPin] = useState<Pin | null>(null)
  // Mirrors `pin` for code that runs between renders: the follow effect must
  // know the pin's source and reading the moment a new fix lands.
  const pinRef = useRef<Pin | null>(null)
  const updatePin = (next: Pin | null) => {
    pinRef.current = next
    setPin(next)
  }
  const selectedCoordinate = pin?.coords ?? null
  const [showAverage, setShowAverage] = useState(false)
  // Mirrors outOfBoundary, so a following pin can tell a change from a repeat.
  const outOfBoundaryRef = useRef(false)
  // Where the water check last ran for a following pin.
  const lastWaterCheckRef = useRef<[number, number] | null>(null)
  // "Tap the map" until a pin is down, then "confirm the spot". Lifting the
  // pin brings the first instruction back.
  useGuideSignal(
    GUIDE_FACTS.POINT_PLACED,
    Boolean(selectedCoordinate && selectedCoordinate[0] !== 0),
  )
  const MapBounds = useSelector((state: RootState) => state.mapBoundState)
  const { boundary } = useSelector((state: RootState) => state.sampleTree)
  const currentUserLocation = useSelector(
    (state: RootState) => state.gpsState.user_location,
  )
  const gpsAccuracy = useSelector((state: RootState) => state.gpsState.accuracy)
  const lastFixAt = useSelector((state: RootState) => state.gpsState.last_fix_at)
  const gpsMocked = useSelector((state: RootState) => state.gpsState.is_mocked)
  const mainMapView = useSelector(
    (state: RootState) => state.displayMapState.mainMapView
  )
  const { updateInterventionLocation, addInterventionMetadataEntry, setInterventionLocationProvenance } =
    useInterventionManagement()
  const dispatch = useDispatch()
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const toast = useToast()

  const cameraRef = useRef<CameraRef>(null)
  const mapRef = useRef<MapRef>(null)
  const water = useWaterCheck(mapRef)

  const { species_required, is_multi_species, has_sample_trees } = setUpIntervention(interventionKey)
  const [mapRender, setMapRender] = useState(false)


  useEffect(() => {
    if (!mapRender) {
      const timer = setTimeout(() => {
        handleCameraViewChange()
      }, 300)
      return () => clearTimeout(timer)
    }
  }, [MapBounds])


  // A pin on the phone's current reading. An accuracy of 0 is the store's way
  // of saying the OS gave none, so it is unknown here, never perfect.
  const gpsPin = (): Pin => ({
    coords: [currentUserLocation[0], currentUserLocation[1]],
    source: 'gps',
    accuracy: gpsAccuracy > 0 ? roundAccuracy(gpsAccuracy) : null,
    fixAt: lastFixAt,
    mocked: gpsMocked,
  })

  // Centre on the user and drop the pin on the first usable fix, then keep a
  // GPS pin on the best recent reading until the person moves it themselves.
  //
  // The pin used to be dropped once and never moved. The first fix is usually
  // the worst of the session (a cached or Wi-Fi position, often 30-100 m out),
  // and the GPS then settles to a few metres while the person stands there. The
  // header turned green, the poor-accuracy check read that green figure, and
  // the pin still sat on the first fix: a loose point saved under a good
  // number. Now the pin improves with the GPS, and the check reads the pin.
  //
  // The camera still moves only once. Easing it on every fix (about once a
  // second) kept the map permanently mid-animation, which is what once left
  // the confirm button spinning forever. A tapped, averaged or Garmin pin is
  // never moved by a fix; the locate button is the way back to following.
  const hasAutoPlacedRef = useRef(false)

  useEffect(() => {
    if (!mapRender) return
    if (!currentUserLocation || currentUserLocation[0] === 0) return
    if (!hasAutoPlacedRef.current) {
      hasAutoPlacedRef.current = true
      handleCamera2()
      placePin(gpsPin())
      return
    }
    const current = pinRef.current
    if (current?.source !== 'gps') return
    const next = gpsPin()
    if (shouldFollow(current, next.coords, gpsAccuracy)) {
      placePin(next, true)
    }
  }, [currentUserLocation, lastFixAt, mapRender])


  // An explicit press of the locate button: re-centre and put the pin back on
  // the GPS, where it follows again.
  useEffect(() => {
    if (!recenterRequest) return
    if (!currentUserLocation || currentUserLocation[0] === 0) return
    hasAutoPlacedRef.current = true
    handleCamera2()
    placePin(gpsPin())
  }, [recenterRequest])


  // The sample tree loop pops back to this screen rather than mounting a fresh
  // one, so local state survives between trees. Clear the pin on focus:
  // onSelectLocation accepts whatever is in selectedCoordinate without asking
  // for a fresh tap, so a leftover value would register the next tree at the
  // previous tree's exact coordinate.
  useFocusEffect(
    useCallback(() => {
      updatePin(null)
      setOutOfBoundary(false)
      outOfBoundaryRef.current = false
      water.checkPin(null)
      // Let the next tree in the loop get its own auto-centre and pin from the
      // next fix, which is at most a second away while this screen is mounted.
      hasAutoPlacedRef.current = false
    }, [])
  )


  const handleCameraViewChange = () => {
    if (cameraRef?.current) {
      const { bounds, key } = MapBounds
      const hasValidBounds = Array.isArray(bounds) && bounds.length === 4 && bounds.every(Number.isFinite)
      if (key === 'POINT_MAP' && hasValidBounds) {
        cameraRef.current.fitBounds(
          [bounds[0], bounds[1], bounds[2], bounds[3]],
          { padding: { top: 40, right: 40, bottom: 40, left: 40 }, duration: 1000 },
        )
      } else {
        handleCamera()
      }
      setMapRender(true)
    }
  }

  const handleCamera = () => {
    if (!currentUserLocation || currentUserLocation[0] === 0) {
      return
    }
    if (cameraRef?.current) {
      cameraRef.current.easeTo({
        center: [...currentUserLocation],
        zoom: 15,
        duration: 1000,
      })
    }
  }

  const handleCamera2 = () => {
    if (!currentUserLocation || currentUserLocation[0] === 0) {
      return
    }
    if (cameraRef?.current) {
      cameraRef.current.easeTo({
        center: [...currentUserLocation],
        zoom: 15,
        duration: 1000,
      })
    }
  }

  const getMarkerJSON = () => {
    const data = makeInterventionGeoJson('Polygon', boundary, uuid(), { key: interventionKey })
    setGeoJSON(data.geoJSON)
  }


  useEffect(() => {
    if (has_sample_trees) {
      getMarkerJSON()
    }
  }, [boundary])





  // The record of how this point was taken (see src/gps/provenance.ts).
  const pinProvenance = (current: Pin): LocationProvenance => ({
    source: current.source,
    accuracy: current.source === 'gps' || current.source === 'average' ? current.accuracy : null,
    readings: current.readings,
    skipped: current.skipped,
    mocked: current.mocked,
    precise: getUserLocation().precise,
    capturedAt: Date.now(),
  })

  const onSelectLocation = async () => {
    if (submitting) return
    const current = pinRef.current
    if (!current || current.coords[0] === 0) {
      toast.show("Please tap your location on the map")
      return
    }
    // A Garmin fix is its own survey and does not need the phone to know
    // where it is.
    if (current.source !== 'garmin' && currentUserLocation && currentUserLocation[0] === 0) {
      toast.show("Please tap your location on the map")
      return
    }
    const selected = current.coords
    const provenance = pinProvenance(current)
    if (has_sample_trees) {
      // Per tree: the accuracy travels with this tree's coordinate to the
      // measurement screen, which stores it on the tree.
      dispatch(updateSampleTreeCoordinates([selected]))
      dispatch(updateSampleTreeLocationFix(provenance))
      if (current.garmin) {
        // Not awaited, as before: bookkeeping, and the hook logs failures.
        void recordGarminFixMetaData(
          form_id,
          current.garmin.point,
          current.garmin.deviceName,
          addInterventionMetadataEntry,
        )
      }
    } else {
      const { coordinates } = makeInterventionGeoJson('Point', [selected], '')
      setSubmitting(true)
      const result = await updateInterventionLocation(form_id, { type: 'Point', coordinates: coordinates }, false)
      if (result) {
        // Written on confirm, not when a source offered a point: a Garmin fix
        // the person then tapped away from no longer describes the location.
        await setInterventionLocationProvenance(
          form_id,
          provenance,
          current.garmin
            ? garminFixMetaEntries(current.garmin.point, current.garmin.deviceName)
            : locationMetaEntries(provenance),
          ALL_LOCATION_META_LABELS,
        )
      }
      setSubmitting(false)
      if (!result) {
        errorHaptic()
        toast.show("Error occurred while updating intervention location")
        return;
      }
    }
    if (species_required) {
      if (is_multi_species) {
        navigation.navigate('TotalTrees', { isSelectSpecies: true, interventionId: form_id })
      } else {
        navigation.navigate('ManageSpecies', { manageSpecies: false, id: form_id })
      }
    } else {
      navigation.navigate('DynamicForm', { id: form_id })
    }
  }



  const handleAcceptAccuracyAlert = () => {
    setAlertModal(false);
  };

  const handleRejectAccuracyAlert = () => {
    setAlertModal(false);
    onSelectLocation();
  };

  // Judges the point being saved, not the GPS in general. It used to read the
  // header's live accuracy, which says nothing about a pin dropped on an
  // earlier, looser fix.
  const isPoorPin = (current: Pin) => {
    switch (current.source) {
      case 'gps':
        return current.accuracy === null ||
          current.accuracy >= POOR_ACCURACY_M ||
          current.fixAt === null ||
          Date.now() - current.fixAt > FIX_MAX_AGE_MS
      case 'average':
        return current.accuracy === null || current.accuracy >= POOR_ACCURACY_M
      case 'garmin':
        // The Garmin flow warns about its own quality before the pin lands,
        // and the phone's accuracy says nothing about a point it did not take.
        return false
      case 'map': {
        // Unchanged for a tapped pin: still a check that the phone knows where
        // it is, since a pin is usually tapped against the blue dot.
        const { accuracy, isStale } = getUserLocation()
        return isStale || accuracy >= POOR_ACCURACY_M
      }
    }
  }

  const checkForAccuracy = async () => {
    const current = pinRef.current
    if (current && isPoorPin(current)) {
      setAlertModal(true)
    } else {
      onSelectLocation()
    }
  }

  const handleMarkerValidation = (coords: number[]) => {
    if (has_sample_trees) {
      const isValidPoint = validateMarkerForSampleTree(
        coords,
        tree_details,
      )
      return isValidPoint;
    } else {
      return true;
    }
  }


  // Place the pin and run boundary validation. The Marker (anchor="bottom")
  // sits its tip on this exact point, so what the user sees is what gets saved.
  // Shared by every way a pin can land.
  //
  // `quiet` is for a pin following the GPS, which moves about once a second:
  // it only speaks up when the pin crosses from valid to invalid, and only
  // re-checks for water once it has moved WATER_RECHECK_M, so a person standing
  // near a sample tree is not buzzed and toasted every second.
  const placePin = (next: Pin, quiet = false) => {
    const coords = next.coords
    updatePin(next)
    const lastWater = lastWaterCheckRef.current
    if (!quiet || !lastWater || distanceMeters(lastWater[1], lastWater[0], coords[1], coords[0]) >= WATER_RECHECK_M) {
      lastWaterCheckRef.current = coords
      water.checkPin(coords)
    }
    if (has_sample_trees && geoJSON) {
      const validMarker = isPointInPolygon(coords, geoJSON)
      const validSampleTree = handleMarkerValidation(coords)
      const invalid = !validSampleTree || !validMarker
      const announce = !quiet || (invalid && !outOfBoundaryRef.current)
      if (!validSampleTree && announce) {
        errorHaptic()
        toast.show("Point is very close to already registered sample tree.", {
          type: "normal",
          placement: "bottom",
          duration: 2000,
          animationType: "slide-in",
        })
      }
      if (invalid && announce) {
        errorHaptic()
      }
      outOfBoundaryRef.current = invalid
      setOutOfBoundary(invalid)
    } else {
      outOfBoundaryRef.current = false
      setOutOfBoundary(false)
    }
  }

  const handleUseAverage = (result: AveragedPosition) => {
    setShowAverage(false)
    placePin({
      coords: result.coords,
      source: 'average',
      accuracy: roundAccuracy(result.accuracy),
      fixAt: null,
      mocked: result.mocked,
      readings: result.readings,
      skipped: result.skipped,
    })
    cameraRef.current?.easeTo({ center: result.coords, duration: 600 })
  }

  // A coordinate from the watch is already a surveyed point, so it goes
  // straight to the pin. The camera follows it rather than the other way
  // round: the user is looking at the map, and a pin that lands off screen
  // reads as nothing having happened.
  //
  // The Garmin provenance is written when the location is confirmed, with the
  // rest of the location record, so a fix the person then taps away from does
  // not leave "GPS Source: Garmin" on a tapped point.
  const handleGarminFix = (
    coords: [number, number],
    point: GarminPoint,
    deviceName: string | null,
  ) => {
    placePin({ coords, source: 'garmin', accuracy: null, fixAt: null, mocked: false, garmin: { point, deviceName } })
    cameraRef.current?.easeTo({ center: coords, zoom: 18, duration: 600 })
  }

  // Drop the pin exactly where the user taps. maplibre gives the tapped
  // geo coordinate as event.nativeEvent.lngLat ([lng, lat]).
  const handleMapPress = (event: { nativeEvent?: { lngLat?: [number, number] } }) => {
    const coords = event?.nativeEvent?.lngLat
    if (!coords || coords.length < 2 || coords[0] === 0) {
      return
    }
    placePin({ coords: [coords[0], coords[1]], source: 'map', accuracy: null, fixAt: null, mocked: false })
  }

  return (
    <View style={styles.container}>
      <GuideTarget id={GUIDE_TARGETS.POINT_MAP} style={styles.map}>
        <Map
          style={styles.mapFill}
          ref={mapRef}
          logo={false}
          attribution={false}
          onPress={handleMapPress}
          onDidFinishLoadingMap={!mapRender ? handleCameraViewChange : null}
          onRegionDidChange={water.retry}
          onDidFinishRenderingMapFully={water.retry}
          mapStyle={mainMapView === 'SATELLITE' ? SatelliteLayer : MapStyle}>
          <Camera ref={cameraRef} maxZoom={18} />
          <AccurateUserLocation minDisplacement={1} />
          {/* Boundary of the site picked for this intervention, outline only.
              site_id is 'other' (or empty) when no real site was chosen --
              in that case no boundary is drawn. */}
          {!!siteId && siteId !== 'other' && (
            <SiteMapSource isSatellite={mainMapView === 'SATELLITE'} siteId={siteId} />
          )}
          {geoJSON && (
            <MapShapeSource
              geoJSON={[geoJSON]}
              onShapeSourcePress={() => { }}
              showError={outOfBoundary}
            />
          )}
          {has_sample_trees && <MapMarkers
            hasSampleTree={has_sample_trees}
            sampleTreeData={tree_details} />}
          {selectedCoordinate && (
            <Marker lngLat={selectedCoordinate} anchor="bottom">
              <MapPin fill={outOfBoundary || water.isWater ? Colors.LIGHT_RED : Colors.NEW_PRIMARY} />
            </Marker>
          )}
        </Map>
      </GuideTarget>
      <SatelliteIconWrapper low />
      <GarminGpsButton
        onFix={handleGarminFix}
        origin={
          currentUserLocation && currentUserLocation[0] !== 0
            ? [currentUserLocation[0], currentUserLocation[1]]
            : null
        }
        bottom={scaleSize(240)}
      />
      {/* <MapZoomScale mapRef={mapRef} position="top-left" padTop={20} /> */}
      {mapRender && (
        <PinAccuracyBar
          source={pin?.source ?? null}
          accuracy={pin?.accuracy ?? null}
          readings={pin?.readings}
          onAverage={() => setShowAverage(true)}
          style={styles.pinBar}
        />
      )}
      <GuideTarget id={GUIDE_TARGETS.POINT_CONFIRM} style={styles.btnContainer}>
        <CustomButton
          label={i18next.t('label.tree_map_marking_btn')}
          pressHandler={() => water.confirmPin(checkForAccuracy)}
          loading={submitting}
          disable={submitting || outOfBoundary || !selectedCoordinate}
        />
      </GuideTarget>
      <AlertModal
        visible={alertModal}
        heading={i18next.t('label.poor_accuracy')}
        message={i18next.t('label.poor_accuracy_message')}
        primaryBtnText={i18next.t('label.try_again')}
        secondaryBtnText={i18next.t('label.continue')}
        onPressPrimaryBtn={handleAcceptAccuracyAlert}
        onPressSecondaryBtn={handleRejectAccuracyAlert}
        showSecondaryButton={true}
      />
      {water.modal}
      <AveragePositionModal
        visible={showAverage}
        onCancel={() => setShowAverage(false)}
        onUse={handleUseAverage}
      />
    </View>
  )
}

export default PointMarkerMap

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  map: {
    flex: 1,
    alignSelf: 'stretch',
  },
  // The GuideTarget wrapper takes the map's place in the flex column, so the
  // map itself just fills the wrapper.
  mapFill: {
    width: '100%',
    height: '100%',
  },
  btnContainer: {
    position: 'absolute',
    bottom: 30,
    width: '100%',
    height: 80,
  },
  // Just above the confirm button, centred so it clears the locate and
  // satellite buttons on the right.
  pinBar: {
    position: 'absolute',
    bottom: 112,
  },
})
