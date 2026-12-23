import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Map, Camera, CameraRef, MapRef } from '@maplibre/maplibre-react-native';
import AccurateUserLocation from 'src/components/map/AccurateUserLocation'
import ActiveMarkerIcon from '../common/ActiveMarkerIcon';
import { useSelector } from 'react-redux';
import { RootState } from 'src/store';
import CustomButton from '../common/CustomButton';
import * as turf from '@turf/turf'
import { PLOT_SHAPE } from 'src/types/type/app.type';
import PlotShapeSource from './PlotShapeSource';
import GarminGpsButton from './GarminGpsButton';
import useMonitoringPlotManagement from 'src/hooks/realm/useMonitoringPlotManagement';
import { Typography, Colors } from 'src/utils/constants';
import { scaleSize, scaleFont } from 'src/utils/constants/mixins';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from 'src/types/type/navigation.type';
import { useToast } from 'react-native-toast-notifications';
import bbox from '@turf/bbox'
import { makeInterventionGeoJson } from 'src/utils/helpers/interventionFormHelper';
import { PlantedPlotSpecies } from 'src/types/interface/slice.interface';
import { isPointInPolygon, validateMarkerForSampleTree } from 'src/utils/helpers/turfHelpers';
import PlotMarker from './PlotMarker';
import i18next from 'src/locales/index'
import GuideTarget from 'src/components/guide/GuideTarget'
import { GUIDE_FACTS, GUIDE_TARGETS } from 'src/guide/guides'
import { useGuideSignal } from 'src/guide/guideStore'
import useWaterCheck from 'src/hooks/useWaterCheck'
import useFollowUser from 'src/hooks/useFollowUser'
import AlertModal from '../common/AlertModal'
import getUserLocation from 'src/utils/helpers/getUserLocation'
import { CornerFix, LocationProvenance } from 'src/gps/provenance'
import { POOR_ACCURACY_M } from 'src/gps/constants'
import { AveragedPosition, averagedFix } from 'src/gps/averaging'
import PinAccuracyBar from './PinAccuracyBar'
import AveragePositionModal from './AveragePositionModal'


// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')


interface Props {
  plot_shape: PLOT_SHAPE,
  radius: number,
  length: number,
  width: number,
  plotId: string
  initialPolygon: Array<number[]>
  isMarking?: boolean
  plantId?: string
  plantedTrees?: PlantedPlotSpecies[]
  isEdit: boolean
  showNewDimensionModal: () => void
  // Bumped by the screen's locate button: start following the user again.
  recenterRequest?: number
  // Tells the screen whether the map is following, for the locate button.
  onFollowingChange?: (following: boolean) => void
}


const CreatePlotMapDetail = (props: Props) => {
  const { showNewDimensionModal, isEdit, plot_shape, radius, length, width, plotId, initialPolygon, isMarking, plantId, plantedTrees, recenterRequest = 0, onFollowingChange } = props
  const cameraRef = useRef<CameraRef>(null)
  const mapRef = useRef<MapRef>(null)
  const water = useWaterCheck(mapRef)
  // Follows the user while the centre (or a plant) is being placed, so they
  // can walk to the spot and mark it. A pan ends it; the locate button
  // resumes it. Placing the centre ends it too, so the drawn plot can be
  // framed.
  const followUser = useFollowUser(cameraRef)
  // How the plot centre on screen was measured, saved with the plot.
  const centreFixRef = useRef<CornerFix | null>(null)
  // A centre waiting on the poor-accuracy question.
  const [poorCentre, setPoorCentre] = useState<{ coords: [number, number]; fix: CornerFix } | null>(null)
  // The Average sheet, for a careful centre or plant position.
  const [showAverage, setShowAverage] = useState(false)
  const gpsAccuracy = useSelector((state: RootState) => state.gpsState.accuracy)

  useEffect(() => {
    onFollowingChange?.(followUser.following)
  }, [followUser.following])
  const currentUserLocation = useSelector(
    (state: RootState) => state.gpsState.user_location,
  )
  const [plotCoordinates, setPlotCoordinates] = useState<Array<number[]>>([])
  const [updatedCoords, setUpdatedCoords] = useState<Array<number[]>>([])
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const { updatePlotLocation, updatePlotPlantLocation } = useMonitoringPlotManagement()
  // Covers the plant-location write only. It used to track camera movement
  // instead, which is what left the button disabled: see the note on the
  // first-fix effect below.
  const [submitting, setSubmitting] = useState(false)
  const toast = useToast()
  // "Place the centre" until the shape is drawn, then "check the shape".
  // Reset clears it, which brings the first instruction back.
  useGuideSignal(GUIDE_FACTS.PLOT_DRAWN, plotCoordinates.length > 0)



  // Centre on the user once, on the first usable fix.
  //
  // The effect below used to run on every change of currentUserLocation, which
  // the shared GPS watch dispatches about once a second (useLocationPermission
  // keeps distanceInterval at 0 on purpose, so a user standing still still gets
  // updates). Each run started a 1000ms easeTo, so a new camera animation began
  // before the previous one ended and the map was never still:
  // onRegionIsChanging held `loading` true forever and both footer buttons
  // stayed disabled for the whole session.
  //
  // The two effects share one latch, so whichever lands first wins and the
  // other stands down.
  const hasAutoCenteredRef = useRef(false)

  // A new plot follows the user from the start. Marking a plant in an
  // existing plot centres once and leaves the plot framed: the user can turn
  // following on with the locate button.
  const startFromUser = () => {
    if (initialPolygon?.length) {
      handleCamera()
    } else {
      followUser.follow(currentUserLocation)
    }
  }

  useEffect(() => {
    if (initialPolygon?.length) return
    const timer = setTimeout(() => {
      if (hasAutoCenteredRef.current || cameraRef.current === null) return
      if (!currentUserLocation || currentUserLocation[0] === 0) return
      hasAutoCenteredRef.current = true
      startFromUser()
    }, 500)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (hasAutoCenteredRef.current || cameraRef.current === null) return
    if (!currentUserLocation || currentUserLocation[0] === 0) return
    hasAutoCenteredRef.current = true
    startFromUser()
  }, [currentUserLocation])

  useEffect(() => {
    if (!recenterRequest) return
    if (!currentUserLocation || currentUserLocation[0] === 0) return
    hasAutoCenteredRef.current = true
    followUser.follow(currentUserLocation)
  }, [recenterRequest])


  useEffect(() => {
    if (initialPolygon?.length) {
      setPlotCoordinates(initialPolygon)
    }
  }, [initialPolygon, isEdit])

  useEffect(() => {
    if (plotCoordinates.length > 0) {
      setTimeout(() => {
        setBounds()
      }, 300);
    }
  }, [plotCoordinates])


  const setBounds = () => {
    // @ts-expect-error: Property 'foo' does not exist on type 'Bar'.
    const { geoJSON } = makeInterventionGeoJson('Polygon', plotCoordinates[0], '');
    const bounds = bbox(geoJSON)
    cameraRef.current.fitBounds(
      [bounds[0], bounds[1], bounds[2], bounds[3]],
      { padding: { top: 20, right: 20, bottom: 20, left: 20 }, duration: 1000 },
    )
  }

  const handleCamera = () => {
    // [0, 0] is the slice's placeholder before the first fix, not a position
    // in the Gulf of Guinea.
    if (!currentUserLocation || currentUserLocation[0] === 0) {
      return
    }
    cameraRef.current.easeTo({
      center: [...currentUserLocation],
      zoom: 15,
      duration: 1000,
    })
  }

  const calculateCorner = (center: number[], distance: number, bearing: number) => {
    const point = turf.point(center);
    return turf.destination(point, distance, bearing, { units: 'meters' }).geometry.coordinates;
  }

  const getPolygonCoords = (center: number[]) => {
    const lengthMeters = length;
    const widthMeters = width;
    const halfLength = lengthMeters / 2;
    const halfWidth = widthMeters / 2;
    // Calculate the four corners
    const topCenter = calculateCorner(center, halfLength, 0);
    const bottomCenter = calculateCorner(center, halfLength, 180);

    const topLeft = calculateCorner(topCenter, halfWidth, 270);
    const topRight = calculateCorner(topCenter, halfWidth, 90);
    const bottomLeft = calculateCorner(bottomCenter, halfWidth, 270);
    const bottomRight = calculateCorner(bottomCenter, halfWidth, 90);
    return [topRight, bottomRight, bottomLeft, topLeft, topRight]
  }

  const getCircularCoords = (center: number[]) => {
    const circleGeoJSON = turf.circle(center, radius, {
      steps: 100, // Number of steps to approximate the circle (higher number = smoother circle)
      units: 'meters' // Units for the radius
    });
    return circleGeoJSON.geometry.coordinates[0]
  }

  // The coordinate is a parameter so a watch fix can take the same path as
  // the crosshair. Left out, it falls back to the map centre, which is what
  // the on-screen button has always done.
  const handleContinuePress = async (coordinate?: [number, number], garminDevice?: string | null) => {
    if (coordinate) {
      const fix: CornerFix = { source: 'garmin', accuracy: null, mocked: false, garminDevice: garminDevice ?? null }
      await water.guard(coordinate, () => drawPlotAt(coordinate, fix))
      return
    }
    // While following, the centre is the latest live reading; otherwise the
    // map centre under the crosshair.
    const point = followUser.readPoint(await mapRef.current.getCenter())
    if (!point) return
    if (point.poor) {
      setPoorCentre({ coords: point.coords, fix: point.fix })
      return
    }
    await water.guard(point.coords, () => drawPlotAt(point.coords, point.fix))
  }

  const drawPlotAt = (centerCoordinates: number[], fix: CornerFix | null) => {
    centreFixRef.current = fix
    // The shape is about to be framed, and following would take the camera
    // straight back to the user.
    followUser.stopFollowing()
    let updatedCoords = []
    if (plot_shape === 'CIRCULAR') {
      updatedCoords = getCircularCoords(centerCoordinates)
    } else {
      updatedCoords = getPolygonCoords(centerCoordinates)
    }
    if (isEdit) {
      setUpdatedCoords([updatedCoords])
    } else {
      setPlotCoordinates([updatedCoords])
    }
  }


  const setSampleMarker = async (coordinate?: [number, number]) => {
    const centerCoordinates = coordinate ?? followUser.readPoint(await mapRef.current.getCenter())?.coords
    if (!centerCoordinates) return
    const validMarker = isPointInPolygon(centerCoordinates, {
      "type": "Feature",
      "properties": {},
      "geometry": {
        "coordinates": plotCoordinates,
        "type": "Polygon"
      }
    })
    if (!validMarker) {
      toast.show('Selected point is outside polygon')
      return
    }

    const isValidPoint = validateMarkerForSampleTree(
      centerCoordinates,
      plantedTrees,
    )
    if (!isValidPoint) {
      toast.show('Selected point is close to already existing point')
      return
    }
    await water.guard(centerCoordinates, () => savePlantLocation(centerCoordinates))
  }

  const savePlantLocation = async (centerCoordinates: number[]) => {
    // updatePlotPlantLocation refuses a synced plant (it is read-only on device);
    // only navigate on a real update so we don't pretend a blocked edit succeeded.
    if (submitting) return
    setSubmitting(true)
    let updated: boolean
    try {
      updated = await updatePlotPlantLocation(plotId, plantId, centerCoordinates[1], centerCoordinates[0])
    } finally {
      setSubmitting(false)
    }
    if (!updated) {
      toast.show("This plant is already synced and its location can't be changed.")
      return
    }
    navigation.replace("PlotDetails", { id: plotId })
  }

  // This screen marks two different things depending on how it was opened:
  // the plot centre, or one plant inside an existing plot. The watch feeds
  // whichever one is on screen.
  const handleGarminFix = async (coords: [number, number], _point: unknown, deviceName: string | null) => {
    // Following would pull the camera straight back to the phone.
    followUser.stopFollowing()
    cameraRef.current?.easeTo({ center: coords, zoom: 18, duration: 600 })
    if (isMarking) {
      await setSampleMarker(coords)
    } else {
      await handleContinuePress(coords, deviceName)
    }
  }

  // Like the watch, the averaged position feeds whichever point this screen is
  // marking, at once: the plot centre, or one plant inside the plot. A plant
  // keeps no record of how it was measured (there is no field for it), so
  // averaging only makes its position steadier.
  const handleUseAverage = async (result: AveragedPosition) => {
    setShowAverage(false)
    if (isMarking) {
      await setSampleMarker(result.coords)
      return
    }
    const fix = averagedFix(result)
    // Averaging leaves weak readings out, so this is rare, but a wide scatter
    // can still give a loose result. Same question as any other weak centre.
    if (fix.accuracy !== null && fix.accuracy >= POOR_ACCURACY_M) {
      setPoorCentre({ coords: result.coords, fix })
      return
    }
    await water.guard(result.coords, () => drawPlotAt(result.coords, fix))
  }

  // The record of how the centre was measured (src/gps/provenance.ts).
  const centreProvenance = (): LocationProvenance | null => {
    const fix = centreFixRef.current
    if (!fix) return null
    return {
      source: fix.source,
      accuracy: fix.accuracy,
      readings: fix.readings,
      skipped: fix.skipped,
      mocked: fix.mocked,
      precise: getUserLocation().precise,
      capturedAt: Date.now(),
    }
  }

  const continueForm = async () => {
    const result = await updatePlotLocation(plotId, plotCoordinates, false, undefined, centreProvenance())
    if (result) {
      navigation.replace("PlotDetails", { id: plotId })
    } else {
      toast.show('Error showing result')
    }
  }

  const checkForWithinPolygon = async (geoJSON) => {
    for (const el of plantedTrees) {
      const validMarker = isPointInPolygon([el.longitude, el.latitude], geoJSON);
      if (!validMarker) {
        return false;
      }
    }
    return true;
  };



  const continueUPdateForm = async () => {
    const isValid = await checkForWithinPolygon({
      "type": "Feature",
      "properties": {},
      "geometry": {
        "coordinates": updatedCoords,
        "type": "Polygon"
      }
    })
    if (!isValid) {
      toast.show("Previously marked points are not within new location")
      return
    }
    const result = await updatePlotLocation(plotId, updatedCoords, isEdit, {
      h: length,
      w: width,
      r: radius
    }, centreProvenance())
    if (result) {
      navigation.replace("PlotDetails", { id: plotId })
    } else {
      toast.show('Error showing result')
    }
  }

  const handlePress = () => {
    setUpdatedCoords([])
    showNewDimensionModal()
  }



  const showOrientationHint = plot_shape === 'RECTANGULAR' && !isMarking

  return (
    <View style={styles.container}>
      <GuideTarget id={GUIDE_TARGETS.PLOT_MAP} style={styles.map}>
      <Map
        style={styles.mapFill}
        ref={mapRef}
        logo={false}
        attribution={false}
        mapStyle={MapStyle}>
        <Camera
          ref={cameraRef}
          trackUserLocation={followUser.trackUserLocation}
          onTrackUserLocationChange={followUser.onTrackUserLocationChange}
        />
        <AccurateUserLocation minDisplacement={1} />
        {plotCoordinates.length > 0 && <PlotShapeSource
          isEdit={isEdit}
          geoJSON={{
            "type": "FeatureCollection",
            "features": [
              {
                "type": "Feature",
                "properties": {},
                "geometry": {
                  "coordinates": plotCoordinates,
                  "type": "Polygon"
                }
              }
            ]
          }} />}
        {updatedCoords.length > 0 && <PlotShapeSource
          isEdit={false}
          geoJSON={{
            "type": "FeatureCollection",
            "features": [
              {
                "type": "Feature",
                "properties": {},
                "geometry": {
                  "coordinates": updatedCoords,
                  "type": "Polygon"
                }
              }
            ]
          }} />}
        {plantedTrees.length > 0 && <PlotMarker sampleTreeData={plantedTrees} onMarkerPress={() => { }} />}
      </Map>
      </GuideTarget>
      <GarminGpsButton
        onFix={handleGarminFix}
        origin={
          currentUserLocation && currentUserLocation[0] !== 0
            ? [currentUserLocation[0], currentUserLocation[1]]
            : null
        }
        bottom={scaleSize(240)}
      />
      {showOrientationHint && (
        <View style={styles.orientationHint} pointerEvents="none">
          <View style={styles.orientationRow}>
            <Text style={styles.orientationArrow}>↕</Text>
            <Text style={styles.orientationText}>{i18next.t('label.plot_length')} ({length}m) · N–S</Text>
          </View>
          <View style={styles.orientationRow}>
            <Text style={styles.orientationArrow}>↔</Text>
            <Text style={styles.orientationText}>{i18next.t('label.plot_width')} ({width}m) · E–W</Text>
          </View>
        </View>
      )}
      {plotCoordinates.length === 0 || isMarking ? <ActiveMarkerIcon /> : null}
      {isEdit ? <ActiveMarkerIcon /> : null}
      {/* The same bar as the tree screen, shown while a point is being
          marked: the centre, a new centre in edit, or a plant. With no pin
          here, it shows the live GPS the Average sheet reads from. */}
      {(isMarking || plotCoordinates.length === 0 || (isEdit && updatedCoords.length === 0)) && (
        <PinAccuracyBar
          source="gps"
          accuracy={gpsAccuracy > 0 ? gpsAccuracy : null}
          onAverage={() => setShowAverage(true)}
          style={styles.pinBar}
        />
      )}

      {plotCoordinates.length > 0 && !isMarking && !isEdit ? (
        <GuideTarget id={GUIDE_TARGETS.PLOT_MAP_CONFIRM} style={styles.btnFooter}>
          <CustomButton
            label={i18next.t('label.reset')}
            containerStyle={styles.btnWrapper}
            pressHandler={() => { setPlotCoordinates([]) }}
            wrapperStyle={styles.borderWrapper}
            labelStyle={styles.highlightLabel}
          />
          <CustomButton
            label={i18next.t('label.continue')}
            containerStyle={styles.btnWrapper}
            pressHandler={continueForm}
            wrapperStyle={styles.opaqueWrapper}
            labelStyle={styles.normalLabel}
          />
        </GuideTarget>
      ) : null}

      {isMarking && (
        <CustomButton
          label={plantId ? "Mark Plant Location" : i18next.t('label.mark_plot_center')}
          containerStyle={styles.btnContainer}
          pressHandler={setSampleMarker}
          disable={submitting}
          loading={submitting}
        />
      )}

      {plotCoordinates.length === 0 || isEdit && updatedCoords.length === 0 ? (
        <CustomButton
          label={i18next.t('label.select_center')}
          containerStyle={styles.btnContainer}
          pressHandler={handleContinuePress}
          disable={submitting}
          loading={submitting}
        />
      ) : null}

      {updatedCoords.length && isEdit ? (
        <View style={styles.btnFooter}>
          <CustomButton
            label="Reset"
            containerStyle={styles.btnWrapper}
            pressHandler={handlePress}
            wrapperStyle={styles.borderWrapper}
            labelStyle={styles.highlightLabel}
          />
          <CustomButton
            label="Save"
            containerStyle={styles.btnWrapper}
            pressHandler={continueUPdateForm}
            wrapperStyle={styles.opaqueWrapper}
            labelStyle={styles.normalLabel}
          />
        </View>
      ) : null}
      <AlertModal
        visible={poorCentre !== null}
        heading={i18next.t('label.poor_accuracy')}
        message={i18next.t('label.gps_poor_point_message')}
        primaryBtnText={i18next.t('label.try_again')}
        secondaryBtnText={i18next.t('label.continue')}
        onPressPrimaryBtn={() => setPoorCentre(null)}
        onPressSecondaryBtn={() => {
          const held = poorCentre
          setPoorCentre(null)
          if (held) {
            void water.guard(held.coords, () => drawPlotAt(held.coords, held.fix))
          }
        }}
        showSecondaryButton={true}
      />
      <AveragePositionModal
        visible={showAverage}
        onCancel={() => setShowAverage(false)}
        onUse={handleUseAverage}
      />
    </View>
  );
}

export default CreatePlotMapDetail

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // GuideTarget renders a plain View around the map: the flex has to sit on
  // the wrapper, with the Map itself filling it.
  map: {
    flex: 1,
    alignSelf: 'stretch',
  },
  mapFill: {
    flex: 1,
  },

  btnFooter: {
    position: 'absolute',
    bottom: 20,
    width: '100%',
    height: scaleSize(70),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  btnContainer: {
    position: 'absolute',
    bottom: 30,
    width: '100%',
    height: scaleSize(70),
  },
  // Just above the marking button (scaleSize(70) tall, 30 from the bottom),
  // centred so it clears the locate button on the right.
  pinBar: {
    position: 'absolute',
    bottom: 30 + scaleSize(70) + 8,
  },
  btnWrapper: {
    flex: 1,
    height: '100%',
  },
  borderWrapper: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 5,
    width: '90%',
    height: '70%',
    backgroundColor: Colors.WHITE,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: Colors.PRIMARY_DARK,
  },
  opaqueWrapper: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 5,
    width: '90%',
    height: '70%',
    backgroundColor: Colors.PRIMARY_DARK,
    borderRadius: 12,
  },
  highlightLabel: {
    fontSize: scaleFont(16),
    color: Colors.PRIMARY_DARK,
    fontFamily: Typography.FONT_FAMILY_BOLD
  },
  normalLabel: {
    fontSize: scaleFont(16),
    color: Colors.WHITE,
    textAlign: 'center',
    fontFamily: Typography.FONT_FAMILY_BOLD
  },
  orientationHint: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 8,
    paddingHorizontal: scaleSize(10),
    paddingVertical: scaleSize(8),
    gap: 4,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  orientationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  orientationArrow: {
    fontSize: scaleFont(14),
    color: Colors.PRIMARY_DARK,
    fontFamily: Typography.FONT_FAMILY_BOLD,
  },
  orientationText: {
    fontSize: scaleFont(12),
    color: Colors.TEXT_COLOR,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
  },
});