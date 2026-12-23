import { StyleSheet, Text, View } from 'react-native'
import React, { useEffect, useRef, useState } from 'react'
import { Map, Camera, CameraRef, MapRef } from '@maplibre/maplibre-react-native'
import AccurateUserLocation from 'src/components/map/AccurateUserLocation'
import { useSelector } from 'react-redux'
import { RootState } from 'src/store'
import CustomButton from '../common/CustomButton'
import { scaleFont, scaleSize } from 'src/utils/constants/mixins'
import ActiveMarkerIcon from '../common/ActiveMarkerIcon'
import LineMarker from './LineMarker'
import AlphabetMarkers from './AlphabetMarkers'
import { useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { RootStackParamList } from 'src/types/type/navigation.type'
import DisplayCurrentPolygonMarker from './DisplayCurrentPolygonMarker'
import { Colors, Typography } from 'src/utils/constants'
import distanceCalculator, { checkIsValidPolygonMarker } from 'src/utils/helpers/turfHelpers'
import { useToast, ToastOptions } from 'react-native-toast-notifications'
import { makeInterventionGeoJson } from 'src/utils/helpers/interventionFormHelper'
import useInterventionManagement from 'src/hooks/realm/useInterventionManagement'
import { GarminPoint } from 'src/garmin'
import { recordGarminFixMetaData } from 'src/utils/helpers/interventionHelper/garminMetaData'
import { errorHaptic } from 'src/utils/helpers/hapticFeedbackHelper'
import SatelliteIconWrapper from './SatelliteIconWrapper'
import GarminGpsButton from './GarminGpsButton'
import SatelliteLayer from 'assets/mapStyle/satelliteView'
import UserlocationMarker from './UserlocationMarker'
import i18next from 'i18next'
import AlertModal from '../common/AlertModal'
import PolygonTracker, { TrackStats } from './PolygonTracker'
import KeepScreenOn from '../common/KeepScreenOn'
import getUserLocation from 'src/utils/helpers/getUserLocation'
import useFollowUser from 'src/hooks/useFollowUser'
import { POOR_ACCURACY_M } from 'src/gps/constants'
import { AveragedPosition, averagedFix } from 'src/gps/averaging'
import PinAccuracyBar from './PinAccuracyBar'
import AveragePositionModal from './AveragePositionModal'
import {
  ALL_LOCATION_META_LABELS,
  CornerFix,
  GARMIN_META_LABELS,
  LocationProvenance,
  locationMetaEntries,
  median,
  PHONE_META_LABELS,
  SOURCE_META_LABEL,
  summarizeCornerFixes,
} from 'src/gps/provenance'
import bbox from '@turf/bbox'
import MapZoomScale from './MapZoomScale'
import SiteMapSource from './SiteMapSource'
import useMapDraft from 'src/hooks/realm/useMapDraft'
import { usePostHog } from 'posthog-react-native'
import { captureAnalyticsEvent, AnalyticsEvents } from 'src/utils/analytics'
import GuideTarget from 'src/components/guide/GuideTarget'
import { GUIDE_FACTS, GUIDE_TARGETS } from 'src/guide/guides'
import { useGuideSignal } from 'src/guide/guideStore'
import useWaterCheck from 'src/hooks/useWaterCheck'


// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')

// Shortest gap between two saves of a route being walked, in ms.
const TRACK_SAVE_INTERVAL = 5000

// How close to corner A a new corner has to land before we read it as the
// surveyor walking back to close the ring rather than marking a new corner.
const CLOSE_LOOP_RADIUS = 5

// Why a corner was refused. A bare boolean used to cover both of these and
// they are not the same thing: 'too_close' is the surveyor's to fix by moving
// a step, 'error' is not theirs at all and telling them to move would send
// them walking for no reason.
type CornerCheck = 'ok' | 'too_close' | 'error'


interface Props {
  species_required: boolean
  form_id: string
  intervention_key: string
  siteId?: string
}

const PolygonMarkerMap = (props: Props) => {
  const { species_required, form_id, intervention_key, siteId } = props
  const [currentCoordinate, setCurrentCoordinate] = useState({
    id: 'A',
    index: 0,
  })
  // Covers the corner commit only. It used to track camera movement instead,
  // which is what left the button disabled forever: see the note on the
  // first-fix effect below.
  const [submitting, setSubmitting] = useState(false)
  // Bumped by the locate button. Any change means "put me back on my own
  // position", which is the only thing that moves the camera to the user once
  // the first fix has landed.
  const [recenterRequest, setRecenterRequest] = useState(0)
  const [trackerModal, setTrackerModal] = useState(false)
  const [closeLoopModal, setCloseLoopModal] = useState(false)
  const [undoModal, setUndoModal] = useState(false)
  // Why the last corner was refused, or null when nothing was. It drives a
  // modal rather than a toast: a refused corner leaves the boundary one short
  // and the surveyor walking on believing it landed, which is the same damage
  // as losing one.
  const [rejectReason, setRejectReason] = useState<CornerCheck | null>(null)
  const [pendingCoordinate, setPendingCoordinate] = useState<[number, number] | null>(null)
  const [lineError, setLineError] = useState(false)
  const [coordinates, setCoordinates] = useState<[number, number][]>([])
  const [trackingState, setTrackingState] = useState('')
  const [trackingGeoJSON, setTrackingGeoJSON] = useState<number[][]>([])
  const [polygonComplete, setPolygonComplete] = useState(false)
  const currentUserLocation = useSelector(
    (state: RootState) => state.gpsState.user_location,
  )
  const gpsAccuracy = useSelector((state: RootState) => state.gpsState.accuracy)
  // How each marked corner was measured, index for index with `coordinates`.
  // Null for corners restored from a draft, which kept only the position.
  const cornerFixesRef = useRef<(CornerFix | null)[]>([])
  // The fix for a corner held by the close-the-loop question.
  const pendingFixRef = useRef<CornerFix | null>(null)
  // A corner waiting on the poor-accuracy question, with its fix.
  const [poorCorner, setPoorCorner] = useState<{ coordinate: number[]; fix: CornerFix } | null>(null)
  // Set once the user has chosen to carry on with poor accuracy, so the
  // question is not put again at every corner of the same weak stretch.
  // Cleared as soon as the GPS is good again.
  const poorAcceptedRef = useRef(false)
  // The Average sheet, for one careful corner.
  const [showAverage, setShowAverage] = useState(false)
  const [trackGpsWeak, setTrackGpsWeak] = useState(false)
  const trackStatsRef = useRef<TrackStats | null>(null)
  const user = useSelector(
    (state: RootState) => state.userState.type,
  )
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const { updateInterventionLocation, addInterventionMetadataEntry, setInterventionLocationProvenance } =
    useInterventionManagement()
  const posthog = usePostHog()
  const { saveDraft, readDraft, clearOwnerDrafts } = useMapDraft()
  const toast = useToast();

  // One toast at a time on this screen.
  //
  // Corners are marked in quick succession, and the library stacks: a second
  // message appears under the first rather than replacing it, so a few corners
  // in a row left a column of cards sitting over the map the surveyor is
  // walking. Clearing what is on screen first means the newest message is
  // always the only one, and is always the one being read.
  const showToast = (message: string, options?: ToastOptions) => {
    toast.hideAll()
    toast.show(message, options)
  }

  const MapBounds = useSelector((state: RootState) => state.mapBoundState)

  const cameraRef = useRef<CameraRef>(null)
  const mapRef = useRef<MapRef>(null)
  const water = useWaterCheck(mapRef)
  // The map follows the walker so each corner can be marked where they stand,
  // without pressing locate first. A pan ends it; the locate button resumes it.
  const followUser = useFollowUser(cameraRef)
  const [mapRender, setMapRender] = useState(false)
  // What the camera should frame after a recovery: the marked corners, or the
  // walked route when there is one. A ref, not state, because the map's load
  // callback fires with whatever closure the render it was attached to
  // captured. Cleared on the first mark or undo, which hands the camera back.
  const restoredCoordsRef = useRef<[number, number][]>([])
  const [trackSeed, setTrackSeed] = useState<number[][]>([])
  // Set once the boundary belongs to the intervention. The tracker saves its
  // route again as it unmounts, which happens after we navigate away, and that
  // late write would otherwise resurrect a draft we just cleared.
  const committedRef = useRef(false)
  // When the walked route was last written, so saves stay spaced out.
  const lastTrackSaveRef = useRef(0)
  const mainMapView = useSelector(
    (state: RootState) => state.displayMapState.mainMapView
  )


  // Bring back whatever the last session marked before it died. Marking a large
  // area is an hour of walking, so losing it to a crash means walking it again.
  useEffect(() => {
    const savedPoints = readDraft('POLYGON', form_id)
    if (savedPoints.length === 0) {
      return
    }
    setCoordinates(savedPoints)
    cornerFixesRef.current = savedPoints.map(() => null)
    setCurrentCoordinate({
      id: String.fromCharCode(65 + savedPoints.length),
      index: savedPoints.length,
    })
    setPolygonComplete(savedPoints.length >= 3)
    // A tracked route only exists alongside its starting corner, so it is read
    // after the marked points and framed instead of them when present.
    const savedTrack = readDraft('TRACK', form_id)
    if (savedTrack.length > 1) {
      // Come back paused, never recording: the phone may have sat in a pocket
      // or moved far since the crash, and auto-resuming would draw a straight
      // line across everything in between.
      restoredCoordsRef.current = savedTrack
      setTrackSeed(savedTrack)
      setTrackingState('pause')
      showToast('Tracking restored, tap Resume to continue', { placement: 'top' })
      return
    }
    restoredCoordsRef.current = savedPoints
    showToast(`Restored ${savedPoints.length} marked ${savedPoints.length === 1 ? 'point' : 'points'}`, { placement: 'top' })
  }, [])

  useEffect(() => {
    if (!mapRender) {
      const timer = setTimeout(() => {
        handleCameraView()
      }, 300)
      return () => clearTimeout(timer)
    }
  }, [MapBounds])


  // Centre on the user once, on the first usable fix.
  //
  // This used to run on every change of currentUserLocation, which the shared
  // GPS watch dispatches about once a second (useLocationPermission keeps
  // distanceInterval at 0 on purpose, so a user standing still still gets
  // updates). Each run started a 1000ms easeTo, so a new camera animation
  // began before the previous one ended and the map was never still:
  // onRegionIsChanging held `loading` true forever and Mark Point stayed
  // disabled for the whole session.
  //
  // After the first fix the camera belongs to the user. The locate button is
  // the way back, through recenterRequest below.
  const hasAutoCenteredRef = useRef(false)

  useEffect(() => {
    if (hasAutoCenteredRef.current || !mapRender) return
    // Recentring on the user would throw away the framing of a restored
    // boundary, so hold the view until they mark or undo a point.
    if (restoredCoordsRef.current.length > 0) return
    if (!currentUserLocation || currentUserLocation[0] === 0) return
    hasAutoCenteredRef.current = true
    followUser.follow(currentUserLocation)
  }, [currentUserLocation, mapRender])

  // An explicit press of the locate button. Unlike the automatic centring it
  // overrides a restored boundary's framing, because the user asked for it.
  //
  // The press bumps recenterRequest before the fresh fix it asks for has
  // landed. With no fix yet in the store, the press used to do nothing and the
  // fix that arrived a moment later was ignored. Hold the request until a
  // usable fix exists, then honour it once.
  const pendingRecenterRef = useRef(false)

  useEffect(() => {
    if (recenterRequest) pendingRecenterRef.current = true
  }, [recenterRequest])

  useEffect(() => {
    if (!pendingRecenterRef.current) return
    if (!currentUserLocation || currentUserLocation[0] === 0) return
    pendingRecenterRef.current = false
    hasAutoCenteredRef.current = true
    followUser.follow(currentUserLocation)
  }, [recenterRequest, currentUserLocation])

  useEffect(() => {
    if (gpsAccuracy > 0 && gpsAccuracy < POOR_ACCURACY_M) {
      poorAcceptedRef.current = false
    }
  }, [gpsAccuracy])

  // The walkthrough says "mark the corners" until the third one, when the
  // Complete footer appears and it switches to "close the shape". A restored
  // draft arrives already complete, which skips straight there.
  useGuideSignal(GUIDE_FACTS.POLYGON_READY, polygonComplete)

  const handleCameraView = () => {
    if (cameraRef?.current) {
      const { bounds, key } = MapBounds
      const hasValidBounds = Array.isArray(bounds) && bounds.length === 4 && bounds.every(Number.isFinite)
      // A restored boundary wins over both the saved bounds and the user's
      // current spot: the whole point is to show them what they already walked.
      if (restoredCoordsRef.current.length > 0) {
        frameRestoredPoints()
      } else if (key === 'POLYGON_MAP' && hasValidBounds) {
        // Maplibre v11 takes one [west, south, east, north] array plus an
        // options object. The old (ne, sw, padding, duration) call handed it a
        // 2-number "bounds" and an array as options, which iOS drops silently,
        // so the map stayed on the world view.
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

  const frameRestoredPoints = () => {
    const points = restoredCoordsRef.current
    if (!cameraRef?.current || points.length === 0) {
      return
    }
    try {
      if (points.length === 1) {
        cameraRef.current.easeTo({ center: points[0], zoom: 17, duration: 1000 })
        return
      }
      const bounds = bbox({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: points },
      } as any)
      cameraRef.current.fitBounds(
        [bounds[0], bounds[1], bounds[2], bounds[3]],
        { padding: { top: 60, right: 60, bottom: 60, left: 60 }, duration: 1000 },
      )
    } catch (error) {
      handleCamera()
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



  // The letter the last marked corner is currently wearing.
  //
  // Corner labels are positional: AlphabetMarkers names each pin by its index,
  // while the banner's "next corner" letter is a separate counter. So removing
  // a corner renames nothing that came before it and shifts the next letter
  // back by one, and the user sees a map that no longer matches the one they
  // walked. Naming the letter in the prompt is the least this can do about
  // that: it says which pin is about to go, in the only name the user has
  // for it.
  const lastCornerLabel =
    coordinates.length > 0
      ? String.fromCharCode(65 + coordinates.length - 1)
      : ''

  // Undo asks first. A corner is an hour of walking in a large area and this
  // button sits a thumb's width under the GPS tile in the header, so a stray
  // tap used to discard real work with nothing to say so afterwards and no way
  // back. Reported from the field on 2026-11-02: a corner vanished mid survey
  // and the next one took its letter, which is exactly this path.
  const handlePreviousPoint = () => {
    if (coordinates.length === 0) {
      return
    }
    setUndoModal(true)
  }

  const removeLastCorner = () => {
    const updatedCoordinates = [...coordinates];
    const removed = updatedCoordinates.pop()
    cornerFixesRef.current = cornerFixesRef.current.slice(0, updatedCoordinates.length)
    setCoordinates(updatedCoordinates)
    restoredCoordsRef.current = []
    saveDraft('POLYGON', form_id, updatedCoordinates)
    setCurrentCoordinate(prevState => ({
      id: String.fromCharCode(prevState.id.charCodeAt(0) - 1),
      index: prevState.index - 1,
    }))
    if (updatedCoordinates.length <= 2) {
      setPolygonComplete(false)
    }
    // Without this a removal left no trace at all, so the next corner simply
    // re-reported a point_count already seen and the two were impossible to
    // tell apart after the fact.
    captureAnalyticsEvent(posthog, AnalyticsEvents.MAP_POLYGON_POINT_UNDONE, {
      surface: 'intervention',
      point_count: updatedCoordinates.length,
      removed_label: removed ? lastCornerLabel : '',
      intervention_key,
    })
  }

  // Everything a corner goes through once its coordinate is known, whatever
  // produced it. The crosshair reads the map centre; the watch reports where
  // it actually is. Both land here so neither can skip the close-the-loop
  // question or the 1 m rule.
  // Typed as number[] rather than a tuple because getCenter() can hand back a
  // short or empty array, and a tuple type would make the guard below dead.
  const commitCoordinate = async (coordinate: number[], fix: CornerFix | null) => {
    if (!coordinate || coordinate.length < 2 || coordinate[0] === 0) {
      showToast("Please click on location")
      return
    }
    const corner = coordinate as [number, number]
    // Walking back onto corner A is how a boundary ends, so a corner that lands
    // on top of it is a question rather than a new corner. Below three corners
    // there is no ring to close yet, and the 1 m rule handles the near miss.
    if (coordinates.length >= 3 && isBackAtFirstCorner(corner)) {
      setPendingCoordinate(corner)
      pendingFixRef.current = fix
      setCloseLoopModal(true)
      return
    }
    // After the close-loop question on purpose: closing on corner A reuses a
    // corner that was already checked.
    await water.guard(corner, () => addCoordinate(corner, fix))
  }


  const onSelectLocation = async () => {
    if (submitting) return
    setSubmitting(true)
    try {
      // While following, the corner is the latest live reading; otherwise the
      // map centre under the crosshair.
      const point = followUser.readPoint(await mapRef.current.getCenter())
      if (!point) {
        return
      }
      // The crosshair records wherever the phone thinks it is, so a phone with
      // no fix cannot place a corner. A watch fix is its own survey and is not
      // held to this, which is why the check lives here and not in commit.
      if (currentUserLocation && currentUserLocation[0] === 0) {
        showToast("Please click on location")
        return
      }
      if (point.poor && !poorAcceptedRef.current) {
        setPoorCorner({ coordinate: point.coords, fix: point.fix })
        return
      }
      await commitCoordinate(point.coords, point.fix)
    } finally {
      setSubmitting(false)
    }
  }

  // Place the corner where the Garmin says it is, then bring the map to it so
  // the crosshair and the recorded corner agree on screen.
  //
  // The metadata entry records the last corner taken this way, not every one
  // of them: it answers whether a handheld was used, not which corners came
  // from it. See `recordGarminFixMetaData`.
  const handleGarminFix = async (
    coords: [number, number],
    point: GarminPoint,
    deviceName: string | null,
  ) => {
    // Following would pull the camera straight back to the phone's position.
    followUser.stopFollowing()
    cameraRef.current?.easeTo({ center: coords, zoom: 18, duration: 600 })
    await commitCoordinate(coords, { source: 'garmin', accuracy: null, mocked: false, garminDevice: deviceName })
    void recordGarminFixMetaData(
      form_id,
      point,
      deviceName,
      addInterventionMetadataEntry,
    )
  }

  // The averaged position becomes the next corner at once, like a Garmin fix:
  // every mark on this screen is a corner, and there is no pin to confirm
  // afterwards. It takes the same road as a tapped corner, so the spacing
  // rule, the back-at-corner-A question and the draft all still apply.
  const handleUseAverage = async (result: AveragedPosition) => {
    setShowAverage(false)
    const fix = averagedFix(result)
    // While following, the camera is already on the person. Otherwise bring
    // the corner into view, or it lands off screen and reads as nothing done.
    if (!followUser.following) {
      cameraRef.current?.easeTo({ center: result.coords, duration: 600 })
    }
    // Averaging leaves weak readings out, so this is rare, but a wide scatter
    // can still give a loose result. Same question as any other weak corner.
    if (fix.accuracy !== null && fix.accuracy >= POOR_ACCURACY_M && !poorAcceptedRef.current) {
      setPoorCorner({ coordinate: result.coords, fix })
      return
    }
    await commitCoordinate(result.coords, fix)
  }

  const isBackAtFirstCorner = (centerCoordinates: [number, number]) => {
    const distanceToStart = distanceCalculator(
      [centerCoordinates[1], centerCoordinates[0]],
      [coordinates[0][1], coordinates[0][0]],
      'meters',
    )
    return distanceToStart <= CLOSE_LOOP_RADIUS
  }

  const addCoordinate = async (centerCoordinates: [number, number], fix: CornerFix | null) => {
    const checkValidDistance = await checkIsValidMarker(centerCoordinates, [...coordinates])
    setLineError(false)
    if (checkValidDistance !== 'ok') {
      errorHaptic()
      // A modal, not a toast. A toast in sunlight is a toast nobody read, and
      // the cost of missing it is a boundary that is quietly one corner short
      // by the time anyone notices.
      setRejectReason(checkValidDistance)
      captureAnalyticsEvent(posthog, AnalyticsEvents.MAP_POLYGON_POINT_REJECTED, {
        surface: 'intervention',
        reason: checkValidDistance,
        point_count: coordinates.length,
        intervention_key,
      })
      return
    }
    const updatedCoordinates = [...coordinates, centerCoordinates]
    cornerFixesRef.current = [...cornerFixesRef.current.slice(0, coordinates.length), fix]
    setCoordinates(updatedCoordinates)
    restoredCoordsRef.current = []
    saveDraft('POLYGON', form_id, updatedCoordinates)
    setCurrentCoordinate(prevState => ({
      id: String.fromCharCode(prevState.id.charCodeAt(0) + 1),
      index: prevState.index + 1,
    }))
    // Track each corner so we can compute drop-off: how many points does a
    // typical user place before abandoning vs completing a polygon?
    captureAnalyticsEvent(posthog, AnalyticsEvents.MAP_POLYGON_POINT_ADDED, {
      point_count: updatedCoordinates.length,
      intervention_key,
    })
    // 1s, not the provider's 5s default. This fires on every corner, and the
    // surveyor is already walking to the next one by the time it lands, so a
    // card that outlives the walk is just something covering the map.
    showToast("Point marked, move to other location", { placement: 'top', duration: 1000 })
    if (coordinates.length >= 2) {
      setPolygonComplete(true)
    }
  }


  // Reports why rather than just whether, and says nothing to the user itself.
  // The caller owns the message, because it is the caller that knows a refusal
  // here means the corner was not recorded at all.
  const checkIsValidMarker = async (centerCoordinates: number[], coords: any): Promise<CornerCheck> => {
    try {
      for (const oneMarker of coords) {
        const isValid = await checkIsValidPolygonMarker(centerCoordinates, oneMarker);
        if (!isValid) {
          return 'too_close'
        }
      }
      return 'ok';
    } catch (error) {
      return 'error'
    }
  };

  // The record for a boundary built from corners. Corners restored from a
  // draft carry no fix and are left out; with none known nothing is written.
  // A Garmin corner keeps the quality entry its own writer left, because that
  // entry is the only place the quality is recorded.
  const saveCornerProvenance = async () => {
    const summary = summarizeCornerFixes(cornerFixesRef.current, getUserLocation().precise, Date.now())
    if (!summary) return
    await setInterventionLocationProvenance(
      form_id,
      summary.provenance,
      locationMetaEntries(summary.provenance, summary.sourceName),
      summary.usedGarmin
        ? [SOURCE_META_LABEL, ...PHONE_META_LABELS]
        : [SOURCE_META_LABEL, ...PHONE_META_LABELS, ...GARMIN_META_LABELS],
    )
  }

  const makeComplete = async () => {
    const finalCoordinates = [...coordinates, coordinates[0]];
    // setCoordinates([...finalCoordinates])
    const data = makeInterventionGeoJson('Point', finalCoordinates, form_id)
    const result = await updateInterventionLocation(form_id, { type: 'Polygon', coordinates: data.coordinates }, false)
    if (!result) {
      errorHaptic()
      showToast('Error occurred while updating location')
      return
    }
    // The intervention owns the boundary now, so the recovery copy can go.
    committedRef.current = true
    clearOwnerDrafts(form_id)
    await saveCornerProvenance()
    // Polygon saved successfully — record point count and type so we can see
    // whether more complex polygons (more corners) have lower completion rates.
    captureAnalyticsEvent(posthog, AnalyticsEvents.MAP_POLYGON_COMPLETED, {
      point_count: coordinates.length,
      intervention_key,
      capture_mode: 'manual',
    })
    if (species_required) {
      navigation.navigate('ManageSpecies', { manageSpecies: false, id: form_id })
    } else {
      navigation.navigate('DynamicForm', { id: form_id })
    }
  }

  const proceedTrackComplete = async () => {
    // setCoordinates([...finalCoordinates])
    const data = makeInterventionGeoJson('Point', trackingGeoJSON[0], form_id)
    const result = await updateInterventionLocation(form_id, { type: 'Polygon', coordinates: data.coordinates }, false)
    if (!result) {
      errorHaptic()
      showToast('Error occurred while updating location')
      return
    }
    committedRef.current = true
    clearOwnerDrafts(form_id)
    // Covers this session's readings. A route restored after a crash has its
    // positions but not their accuracy, so then only the skip count is known.
    const stats = trackStatsRef.current
    const accuracies = stats?.accuracies ?? []
    const trackProvenance: LocationProvenance = {
      source: 'walk',
      accuracy: median(accuracies),
      worstAccuracy: accuracies.length ? Math.max(...accuracies) : null,
      skipped: stats?.skipped ?? 0,
      mocked: stats?.mocked ?? false,
      precise: getUserLocation().precise,
      capturedAt: Date.now(),
    }
    await setInterventionLocationProvenance(
      form_id,
      trackProvenance,
      locationMetaEntries(trackProvenance),
      ALL_LOCATION_META_LABELS,
    )
    // GPS-tracked polygon — point count comes from the recorded track.
    captureAnalyticsEvent(posthog, AnalyticsEvents.MAP_POLYGON_COMPLETED, {
      point_count: trackingGeoJSON[0]?.length ?? 0,
      intervention_key,
      capture_mode: 'gps_track',
    })
    if (species_required) {
      navigation.navigate('ManageSpecies', { manageSpecies: false, id: form_id })
    } else {
      navigation.navigate('DynamicForm', { id: form_id })
    }
  }


  const showTrackerModal = () => {
    setTrackerModal(true)
  }

  const updateTrackState = () => {
    if (trackingState === 'start') {
      showToast("Tracking Paused", { placement: 'center', duration: 1000 })
      setTrackingState("pause")
    } else {
      showToast("Tracking Resumed", { placement: 'center', duration: 1000 })
      setTrackingState("start")
    }
  }

  const makePointLocation = async () => {
    const point = followUser.readPoint(await mapRef.current.getCenter())
    if (!point || point.coords[0] === 0) {
      showToast("Please click on your location")
      return
    }
    if (currentUserLocation && currentUserLocation[0] === 0) {
      showToast("Please click on your location")
      return
    }
    await water.guard(point.coords, () => savePointLocation(point.coords, point.fix))
  }

  const savePointLocation = async (centerCoordinates: number[], fix: CornerFix) => {
    const { coordinates } = makeInterventionGeoJson('Point', [centerCoordinates], '')
    const result = await updateInterventionLocation(form_id, { type: 'Point', coordinates: coordinates }, false)
    if (!result) {
      errorHaptic()
      showToast('Error occurred while updating location')
      return
    }
    committedRef.current = true
    clearOwnerDrafts(form_id)
    const pointProvenance: LocationProvenance = {
      source: fix.source,
      accuracy: fix.accuracy,
      readings: fix.readings,
      skipped: fix.skipped,
      mocked: fix.mocked,
      precise: getUserLocation().precise,
      capturedAt: Date.now(),
    }
    await setInterventionLocationProvenance(
      form_id,
      pointProvenance,
      locationMetaEntries(pointProvenance),
      ALL_LOCATION_META_LABELS,
    )
    if (species_required) {
      navigation.navigate('ManageSpecies', { manageSpecies: false, id: form_id })
    } else {
      navigation.navigate('DynamicForm', { id: form_id })
    }
  }

  // Panning away from a rejected corner clears the error. It no longer touches
  // any loading flag: camera movement is not work the user is waiting on.
  const onRegionDidChange = async () => {
    setLineError(false)
  }

  const handleTrackComplete = (e: any, stats: TrackStats) => {
    trackStatsRef.current = stats
    const bounds = bbox(e)
    {
      cameraRef.current.fitBounds(
        [bounds[0], bounds[1], bounds[2], bounds[3]],
        { padding: { top: 40, right: 40, bottom: 40, left: 40 }, duration: 1000 },
      )
    }
    setTrackingState('complete')
    setTrackingGeoJSON(e.geometry.coordinates)
  }

  const handleInvalidArea = () => {
    setTrackingState('start')
  }

  // The tracker emits a new path every few GPS fixes. Saving all of them would
  // rewrite a list that grows for the whole walk, so writes are spaced out;
  // `force` covers pause and unmount, where the last points matter most.
  const handleTrackPathChange = (path: number[][], force?: boolean) => {
    if (committedRef.current || path.length < 2) {
      return
    }
    const now = Date.now()
    if (!force && now - lastTrackSaveRef.current < TRACK_SAVE_INTERVAL) {
      return
    }
    lastTrackSaveRef.current = now
    saveDraft('TRACK', form_id, path)
  }

  const isTracking = trackingState !== ''
  return (
    <View style={styles.container}>
      {coordinates.length !== 0 && trackingState !== 'complete' ? <DisplayCurrentPolygonMarker
        id={currentCoordinate.id}
        undo={handlePreviousPoint}
        isTracking={isTracking}
        trackingPaused={trackingState === 'pause'}

      /> : null}
      <GuideTarget id={GUIDE_TARGETS.POLYGON_MAP} style={styles.mapWrapper}>
      <View style={styles.mapWrapper}>
      <Map
        style={styles.map}
        ref={mapRef}
        logo={false}
        onDidFinishLoadingMap={!mapRender ? handleCameraView : null}
        onRegionDidChange={onRegionDidChange}
        attribution={false}
        mapStyle={mainMapView === 'SATELLITE' ? SatelliteLayer : MapStyle}>
        <Camera
          ref={cameraRef}
          trackUserLocation={trackingState === 'start' ? 'course' : followUser.trackUserLocation}
          onTrackUserLocationChange={followUser.onTrackUserLocationChange}
        />
        {/* minDisplacement stays 0 so the dot keeps refining while the user
            stands still; a displacement filter freezes it at the first fix. */}
        <AccurateUserLocation minDisplacement={0} />
        {/* Boundary of the site picked for this intervention, outline only.
            site_id is 'other' (or empty) when no real site was chosen --
            in that case no boundary is drawn. */}
        {!!siteId && siteId !== 'other' && (
          <SiteMapSource isSatellite={mainMapView === 'SATELLITE'} siteId={siteId} />
        )}
        {!isTracking && <>
          <LineMarker coordinates={coordinates} isSatellite={mainMapView === 'SATELLITE'} />
          <AlphabetMarkers coordinates={coordinates} />
        </>}
        {isTracking && <PolygonTracker
          handleTrackComplete={handleTrackComplete}
          isSatellite={mainMapView === 'SATELLITE'}
          handleInvalidArea={handleInvalidArea}
          handleCompletePress={trackingState === 'complete'}
          initialCoordinates={trackSeed}
          onPathChange={handleTrackPathChange}
          onGpsWeakChange={setTrackGpsWeak}
          startCoord={coordinates.length > 0 ? coordinates[0] : null} isPaused={trackingState === 'pause'} />}
      </Map>
      {/* The crosshair belongs to the map's own box, not the screen. The corner
          banner above is in normal flow, so the map shrinks by its height the
          moment the first corner lands -- the map centre moves down by half
          that, and a crosshair anchored outside would stop matching the point
          the map actually records from B onwards. */}
      {!isTracking && <ActiveMarkerIcon />}
      {/* Readings are arriving but too weak to keep, so the line has stopped
          growing. Said on the map, where the user is looking, rather than
          left for them to notice. */}
      {trackingState === 'start' && trackGpsWeak && (
        <View style={styles.weakBanner} pointerEvents="none">
          <Text style={styles.weakBannerText}>{i18next.t('label.gps_weak_track')}</Text>
        </View>
      )}
      </View>
      </GuideTarget>
      {trackingState === 'start' && <KeepScreenOn tag="boundary-walk" />}
      <SatelliteIconWrapper bottom={isTracking ? 120 : 0} />
      {/* Hidden while walking the boundary: tracking records a continuous path
          from the phone, and a single watch point has nowhere to go in it. */}
      {!isTracking && (
        <GarminGpsButton
          onFix={handleGarminFix}
          origin={
            currentUserLocation && currentUserLocation[0] !== 0
              ? [currentUserLocation[0], currentUserLocation[1]]
              : null
          }
          bottom={scaleSize(270)}
        />
      )}
      {/* The same bar as the tree screen. There it describes the pin; here
          there is no pin, so it shows the live GPS the next corner and the
          Average sheet both read from. Hidden while walking, for the same
          reason as the Garmin button. */}
      {!isTracking && (
        <PinAccuracyBar
          source="gps"
          accuracy={gpsAccuracy > 0 ? gpsAccuracy : null}
          onAverage={() => setShowAverage(true)}
          style={
            !polygonComplete && coordinates.length === 0 && intervention_key === 'multi-tree-registration'
              ? styles.pinBarHigh
              : styles.pinBar
          }
        />
      )}
      {/* padTop clears the corner banner, which only exists once a corner is
          marked. Both values carry 5 points of air so the card does not sit
          flush against what is above it. */}
      <MapZoomScale mapRef={mapRef} position="top-left" padTop={coordinates.length > 0?80:25}/>
      {polygonComplete && (
        <GuideTarget id={GUIDE_TARGETS.POLYGON_FOOTER} style={styles.btnFooter}>
          <CustomButton
            label="Complete"
            containerStyle={styles.btnWrapper}
            pressHandler={makeComplete}
            wrapperStyle={styles.borderWrapper}
            labelStyle={styles.highlightLabel}
          />
          <CustomButton
            label="Continue"
            containerStyle={styles.btnWrapper}
            pressHandler={onSelectLocation}
            wrapperStyle={styles.opaqueWrapper}
            labelStyle={styles.normalLabel}
          />
        </GuideTarget>
      )}
      {!polygonComplete && coordinates.length === 1 && !isTracking ? (
        <View style={styles.btnFooterTwo}>
          <CustomButton
            label={i18next.t('label.track_button')}
            containerStyle={styles.btnWrapper}
            pressHandler={showTrackerModal}
            wrapperStyle={styles.borderWrapper}
            labelStyle={styles.highlightLabel}
          />
          <CustomButton
            label={i18next.t('label.mark_point')}
            containerStyle={styles.btnWrapper}
            pressHandler={onSelectLocation}
            disable={submitting || lineError}
            loading={submitting}
            wrapperStyle={styles.opaqueWrapper}
            labelStyle={styles.normalLabel}
          />
        </View>
      ) : null}
      {!polygonComplete && coordinates.length < 3 && coordinates.length !== 1 ? (
        <CustomButton
          label={`${i18next.t('label.select_location_continue')}`}
          containerStyle={styles.btnContainer}
          pressHandler={onSelectLocation}
          disable={submitting || lineError}
          loading={submitting}
        />
      ) : null}
      {!polygonComplete && trackingState !== '' ? (
        <View style={styles.btnFooterTwo}>
          <CustomButton
            label={trackingState === 'start' ? "Pause" : trackingState === 'complete' ? 'Back' : "Resume"}
            containerStyle={styles.btnWrapper}
            pressHandler={updateTrackState}
            wrapperStyle={styles.borderWrapper}
            labelStyle={styles.highlightLabel}
          />
          <CustomButton
            label={trackingState === 'complete' ? "Continue" : "Complete"}
            containerStyle={styles.btnWrapper}
            pressHandler={() => {
              if (trackingState !== 'complete') {
                setTrackingState('complete')
              }
              if (trackingState === 'complete' && trackingGeoJSON) {
                proceedTrackComplete()
              }
            }}
            wrapperStyle={styles.opaqueWrapper}
            labelStyle={styles.normalLabel}
          />
        </View>
      ) : null}
      {!submitting && !polygonComplete && coordinates.length === 0 && intervention_key === 'multi-tree-registration' ?
        <CustomButton
          label={`${i18next.t('label.use_point_location')}`}
          containerStyle={styles.pointWrapper}
          pressHandler={makePointLocation}
          wrapperStyle={styles.pointButton}
          labelStyle={styles.highlightLabel}
          hideFadeIn
        /> : null
      }
      {!isTracking && <UserlocationMarker high={coordinates.length === 0 && intervention_key === 'multi-tree-registration'} stopAutoFocus={true} active={followUser.following} onLocate={() => setRecenterRequest(n => n + 1)} />
      }
      {water.modal}
      <AlertModal
        visible={closeLoopModal}
        heading={"Back at corner A"}
        message={`This point is within ${CLOSE_LOOP_RADIUS} m of corner A. Close the area here, or add it as another corner.`}
        primaryBtnText={"Complete"}
        secondaryBtnText={"Add point"}
        onPressPrimaryBtn={() => {
          setCloseLoopModal(false)
          setPendingCoordinate(null)
          makeComplete()
        }}
        onPressSecondaryBtn={() => {
          setCloseLoopModal(false)
          if (pendingCoordinate) {
            addCoordinate(pendingCoordinate, pendingFixRef.current)
          }
          setPendingCoordinate(null)
          pendingFixRef.current = null
        }}
        showSecondaryButton={true}
      />
      {/* Named, because "the last point" means nothing to somebody looking at
          a map of lettered pins, and the letter is what they will be looking
          for when they check the shape afterwards. */}
      <AlertModal
        visible={undoModal}
        heading={`Remove corner ${lastCornerLabel}?`}
        message={`Corner ${lastCornerLabel} is deleted and the next corner you mark takes its letter. This cannot be undone.`}
        primaryBtnText={"Remove"}
        secondaryBtnText={"Keep"}
        onPressPrimaryBtn={() => {
          setUndoModal(false)
          removeLastCorner()
        }}
        onPressSecondaryBtn={() => setUndoModal(false)}
        showSecondaryButton={true}
      />
      <AlertModal
        visible={rejectReason !== null}
        heading={rejectReason === 'error' ? "Corner not marked" : "Too close to another corner"}
        message={
          rejectReason === 'error'
            ? "Something went wrong and this corner was not saved. Try marking it again."
            : `Corners must be at least 1 m apart, so this one was not saved. Move a step and mark corner ${currentCoordinate.id} again.`
        }
        primaryBtnText={"OK"}
        onPressPrimaryBtn={() => setRejectReason(null)}
        showSecondaryButton={false}
      />
      <AlertModal
        visible={poorCorner !== null}
        heading={i18next.t('label.poor_accuracy')}
        message={i18next.t('label.gps_poor_corner_message')}
        primaryBtnText={i18next.t('label.try_again')}
        secondaryBtnText={i18next.t('label.continue')}
        onPressPrimaryBtn={() => setPoorCorner(null)}
        onPressSecondaryBtn={() => {
          const held = poorCorner
          setPoorCorner(null)
          poorAcceptedRef.current = true
          if (held) {
            void commitCoordinate(held.coordinate, held.fix)
          }
        }}
        showSecondaryButton={true}
      />
      <AlertModal
        visible={trackerModal}
        heading={"Track your route"}
        message={"With this feature, you can automatically track records without manually setting markers. You can pause tracking anytime if you notice fluctuations in GPS accuracy. Once finished, simply click 'Complete' to stop tracking."}
        primaryBtnText={"Start Tracking"}
        secondaryBtnText={"Cancel"}
        onPressPrimaryBtn={() => {
          setTrackerModal(false)
          // The walk has its own camera mode, and following must not take the
          // camera back once the walk ends and its outline is framed.
          followUser.stopFollowing()
          setTrackingState('start')
        }}
        onPressSecondaryBtn={() => {
          showToast("Tracking Started")
          setTrackerModal(false)
        }}
        showSecondaryButton={true}
      />
      <AveragePositionModal
        visible={showAverage}
        onCancel={() => setShowAverage(false)}
        onUse={handleUseAverage}
      />
    </View>
  )
}

export default PolygonMarkerMap

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapWrapper: {
    flex: 1,
    alignSelf: 'stretch',
  },
  map: {
    flex: 1,
    alignSelf: 'stretch',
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

  btnFooterTwo: {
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
    bottom: 10,
    width: '100%',
    height: scaleSize(70),
  },
  // Just above the footer buttons (scaleSize(70) tall, 10 to 20 from the
  // bottom), centred so it clears the locate and satellite buttons on the right.
  pinBar: {
    position: 'absolute',
    bottom: scaleSize(70) + 28,
  },
  // Above the "Use point location" button as well, when that is showing.
  pinBarHigh: {
    position: 'absolute',
    bottom: 90 + scaleSize(70) + 8,
  },
  btnWrapper: {
    flex: 1,
    height: '100%',
  },
  // Top right: the zoom scale card owns the top left.
  weakBanner: {
    position: 'absolute',
    top: 12,
    right: 12,
    maxWidth: '55%',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Colors.LIGHT_AMBER,
  },
  weakBannerText: {
    color: Colors.TEXT_COLOR,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: scaleFont(14),
    textAlign: 'center',
  },
  pointWrapper: {
    position: 'absolute',
    bottom: 90,
    width: '100%',
    height: scaleSize(70),
  },
  pointButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 5,
    width: '85%',
    height: '80%',
    backgroundColor: Colors.WHITE,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: Colors.PRIMARY_DARK,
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
})
