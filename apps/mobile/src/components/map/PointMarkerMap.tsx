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
import { updateSampleTreeCoordinates } from 'src/store/slice/sampleTreeSlice'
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
import { Map, Camera, CameraRef, MapRef, UserLocation, Marker } from '@maplibre/maplibre-react-native'
import SatelliteIconWrapper from './SatelliteIconWrapper'
import SatelliteLayer from 'assets/mapStyle/satelliteView'
import MapZoomScale from './MapZoomScale'
import SiteMapSource from './SiteMapSource'
import MapPin from 'assets/images/svg/MapPin.svg'
import { Colors } from 'src/utils/constants'
import { TourTarget } from '@wrack/react-native-tour-guide'
import useInterventionTour, { useTourAction } from 'src/hooks/useInterventionTour'
import { TOUR_TARGETS, TOUR_STEPS } from 'src/utils/tour/interventionTour'
import GarminGpsButton from './GarminGpsButton'
import { scaleSize } from 'src/utils/constants/mixins'
import useWaterCheck from 'src/hooks/useWaterCheck'


// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')

interface Props {
  form_id: string
  interventionKey: INTERVENTION_TYPE
  tree_details: SampleTree[]
  siteId?: string
  // Bumped by the locate button in PointMarkerView. Any change means
  // "put me back on my own position", which is the only thing that moves the
  // camera and the pin once the first fix has landed.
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
  const [selectedCoordinate, setSelectedCoordinate] = useState<[number, number] | null>(null)
  const { advanceIfOn } = useInterventionTour()

  useEffect(() => {
    if (selectedCoordinate && selectedCoordinate[0] !== 0) {
      advanceIfOn(TOUR_STEPS.MAP_TAP)
    }
  }, [selectedCoordinate, advanceIfOn])

  // Tapping anywhere on this tour step confirms, same as the button. Its own
  // guards still run, so a tap before a pin is placed just shows the toast.
  useTourAction(TOUR_STEPS.CONFIRM_LOCATION, () => checkForAccuracy())
  const MapBounds = useSelector((state: RootState) => state.mapBoundState)
  const { boundary } = useSelector((state: RootState) => state.sampleTree)
  const currentUserLocation = useSelector(
    (state: RootState) => state.gpsState.user_location,
  )
  const mainMapView = useSelector(
    (state: RootState) => state.displayMapState.mainMapView
  )
  const { updateInterventionLocation, addInterventionMetadataEntry } =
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


  // Centre on the user and drop the pin once, on the first usable fix.
  //
  // This used to run on every change of currentUserLocation, which the shared
  // GPS watch dispatches about once a second (useLocationPermission keeps
  // distanceInterval at 0 on purpose, so a user standing still still gets
  // updates). Each run started a 1000ms easeTo, so a new camera animation
  // began before the previous one ended and the map was never still:
  // onRegionIsChanging held the old `loading` flag true forever and the
  // confirm button spun and stayed disabled. The same run also re-placed the
  // pin, so a location the user tapped was overwritten within a second.
  //
  // After the first fix the camera and the pin belong to the user. The locate
  // button is the way back, through recenterRequest below.
  const hasAutoPlacedRef = useRef(false)

  useEffect(() => {
    if (hasAutoPlacedRef.current || !mapRender) return
    if (!currentUserLocation || currentUserLocation[0] === 0) return
    hasAutoPlacedRef.current = true
    handleCamera2()
    placePin([currentUserLocation[0], currentUserLocation[1]])
  }, [currentUserLocation, mapRender])


  // An explicit press of the locate button: re-centre and move the pin, which
  // is what the button always did, except now only when it is pressed.
  useEffect(() => {
    if (!recenterRequest) return
    if (!currentUserLocation || currentUserLocation[0] === 0) return
    hasAutoPlacedRef.current = true
    handleCamera2()
    placePin([currentUserLocation[0], currentUserLocation[1]])
  }, [recenterRequest])


  // The sample tree loop pops back to this screen rather than mounting a fresh
  // one, so local state survives between trees. Clear the pin on focus:
  // onSelectLocation accepts whatever is in selectedCoordinate without asking
  // for a fresh tap, so a leftover value would register the next tree at the
  // previous tree's exact coordinate.
  useFocusEffect(
    useCallback(() => {
      setSelectedCoordinate(null)
      setOutOfBoundary(false)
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





  const onSelectLocation = async () => {
    if (submitting) return
    if (!selectedCoordinate || selectedCoordinate[0] === 0) {
      toast.show("Please tap your location on the map")
      return
    }
    if (currentUserLocation && currentUserLocation[0] === 0) {
      toast.show("Please tap your location on the map")
      return
    }
    advanceIfOn(TOUR_STEPS.CONFIRM_LOCATION)
    if (has_sample_trees) {
      dispatch(updateSampleTreeCoordinates([selectedCoordinate]))
    } else {
      const { coordinates } = makeInterventionGeoJson('Point', [selectedCoordinate], '')
      setSubmitting(true)
      const result = await updateInterventionLocation(form_id, { type: 'Point', coordinates: coordinates }, false)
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

  const checkForAccuracy = async () => {
    const { accuracy, isStale } = getUserLocation()
    // No fix yet reads as accuracy 0, which used to sail through this gate as
    // though it were a perfect reading.
    if (isStale || accuracy >= 30) {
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


  // Place the pin at an exact geo coordinate and run boundary validation.
  // The Marker (anchor="bottom") sits its tip on this exact point, so what
  // the user sees is what gets saved. Shared by tap and GPS-button flows.
  const placePin = (coords: [number, number]) => {
    setSelectedCoordinate(coords)
    water.checkPin(coords)
    if (has_sample_trees && geoJSON) {
      const validMarker = isPointInPolygon(coords, geoJSON)
      const validSampleTree = handleMarkerValidation(coords)
      if (!validSampleTree) {
        errorHaptic()
        toast.show("Point is very close to already registered sample tree.", {
          type: "normal",
          placement: "bottom",
          duration: 2000,
          animationType: "slide-in",
        })
      }
      if (!validSampleTree || !validMarker) {
        errorHaptic()
        setOutOfBoundary(true)
      } else {
        setOutOfBoundary(false)
      }
    } else {
      setOutOfBoundary(false)
    }
  }

  // A coordinate from the watch is already a surveyed point, so it goes
  // straight to the pin. The camera follows it rather than the other way
  // round: the user is looking at the map, and a pin that lands off screen
  // reads as nothing having happened.
  const handleGarminFix = (
    coords: [number, number],
    point: GarminPoint,
    deviceName: string | null,
  ) => {
    placePin(coords)
    cameraRef.current?.easeTo({ center: coords, zoom: 18, duration: 600 })
    // Not awaited. The pin is already placed and the person is already moving
    // on; a metadata write is bookkeeping and must not sit in front of them.
    // The hook logs its own failures.
    void recordGarminFixMetaData(
      form_id,
      point,
      deviceName,
      addInterventionMetadataEntry,
    )
  }

  // Drop the pin exactly where the user taps. maplibre gives the tapped
  // geo coordinate as event.nativeEvent.lngLat ([lng, lat]).
  const handleMapPress = (event: { nativeEvent?: { lngLat?: [number, number] } }) => {
    const coords = event?.nativeEvent?.lngLat
    if (!coords || coords.length < 2 || coords[0] === 0) {
      return
    }
    placePin(coords)
  }

  return (
    <View style={styles.container}>
      <TourTarget id={TOUR_TARGETS.POINT_MAP} style={styles.map}>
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
          <UserLocation heading minDisplacement={1} />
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
      </TourTarget>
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
      <TourTarget id={TOUR_TARGETS.POINT_CONFIRM} style={styles.btnContainer}>
        <CustomButton
          label={i18next.t('label.tree_map_marking_btn')}
          pressHandler={() => water.confirmPin(checkForAccuracy)}
          loading={submitting}
          disable={submitting || outOfBoundary || !selectedCoordinate}
        />
      </TourTarget>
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
  // The TourTarget wrapper takes the map's place in the flex column, so the
  // map itself just fills the wrapper. Keeping `map` as the wrapper's style
  // means the measured spotlight region is exactly the map's box.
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
})
