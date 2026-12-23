import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import React, { useEffect, useRef, useState } from 'react'
import { Map, Camera, CameraRef, MapRef } from '@maplibre/maplibre-react-native'
import AccurateUserLocation from 'src/components/map/AccurateUserLocation'
import { useSelector } from 'react-redux'
import { RootState } from 'src/store'
import CustomButton from '../common/CustomButton'
import ActiveMarkerIcon from '../common/ActiveMarkerIcon'
import LineMarker from './LineMarker'
import AlphabetMarkers from './AlphabetMarkers'
import { Colors, Typography } from 'src/utils/constants'
import { scaleSize } from 'src/utils/constants/mixins'
import distanceCalculator from 'src/utils/helpers/turfHelpers'
import { useToast } from 'react-native-toast-notifications'
import { makeInterventionGeoJson } from 'src/utils/helpers/interventionFormHelper'
import { errorHaptic } from 'src/utils/helpers/hapticFeedbackHelper'
import SatelliteIconWrapper from './SatelliteIconWrapper'
import GarminGpsButton from './GarminGpsButton'
import SatelliteLayer from 'assets/mapStyle/satelliteView'
import UserlocationMarker from './UserlocationMarker'
import Icon from '@expo/vector-icons/FontAwesome5';
import CloseIcon from 'assets/images/svg/CloseIconFill.svg'
import i18next from 'i18next'
import useMapDraft from 'src/hooks/realm/useMapDraft'
import bbox from '@turf/bbox'
import GuideTarget from 'src/components/guide/GuideTarget'
import { GUIDE_FACTS, GUIDE_TARGETS } from 'src/guide/guides'
import { useGuideSignal } from 'src/guide/guideStore'
import AlertModal from '../common/AlertModal'
import { usePostHog } from 'posthog-react-native'
import { captureAnalyticsEvent, AnalyticsEvents } from 'src/utils/analytics'
import useWaterCheck from 'src/hooks/useWaterCheck'
import GpsStatusChip from './GpsStatusChip'
import InfoModal from '../common/InfoModal'
import useFollowUser from 'src/hooks/useFollowUser'
import getUserLocation from 'src/utils/helpers/getUserLocation'
import { POOR_ACCURACY_M } from 'src/gps/constants'
import { CornerFix, LocationProvenance, summarizeCornerFixes } from 'src/gps/provenance'
import { AveragedPosition, averagedFix } from 'src/gps/averaging'
import PinAccuracyBar from './PinAccuracyBar'
import AveragePositionModal from './AveragePositionModal'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')

// Draft owner for a site drawn before a project was picked.
const UNASSIGNED_OWNER = 'unassigned-site'

// Why a corner was refused. Mirrors PolygonMarkerMap: 'too_close' is the
// surveyor's to fix by moving a step, 'error' is not theirs at all.
type CornerCheck = 'ok' | 'too_close' | 'error'


interface Props {
    // The drawn shape, and how its corners were measured (null when no corner
    // has a known source, e.g. every corner came back from a draft).
    setGeometry: (d: any, location: LocationProvenance | null) => void
    close: () => void
    projectBounds: any
    // Owner of the draft boundary. A site is drawn per project, so the points
    // are kept apart per project and survive leaving the screen or a crash.
    projectId: string
}

const SiteCreationMap = (props: Props) => {
    const { setGeometry, close, projectBounds, projectId } = props
    // Covers the corner commit only. It used to track camera movement instead,
    // which is what left the button disabled forever: see the note on the
    // first-fix effect below.
    const [submitting, setSubmitting] = useState(false)
    // Bumped by the locate button. Any change means "put me back on my own
    // position", which is the only thing that moves the camera to the user
    // once the first fix has landed.
    const [recenterRequest, setRecenterRequest] = useState(0)
    const [lineError, setLineError] = useState(false)
    const [coordinates, setCoordinates] = useState<[number, number][]>([])
    const [polygonComplete, setPolygonComplete] = useState(false)
    const [undoModal, setUndoModal] = useState(false)
    // This screen covers the header, so the GPS tile lives on the map as a chip.
    const [showGpsInfo, setShowGpsInfo] = useState(false)
    // Why the last corner was refused, or null when nothing was. A modal
    // rather than a toast, because a refused corner leaves the boundary one
    // short and the surveyor walking on believing it landed.
    const [rejectReason, setRejectReason] = useState<CornerCheck | null>(null)
    const posthog = usePostHog()
    const currentUserLocation = useSelector(
        (state: RootState) => state.gpsState.user_location,
    )
    const toast = useToast();
    const { saveDraft, readDraft, clearDraft } = useMapDraft()

    const cameraRef = useRef<CameraRef>(null)
    const mapRef = useRef<MapRef>(null)
    const water = useWaterCheck(mapRef)
    // Follows the walker so a corner is marked where they stand, without
    // pressing locate first. A pan ends it; the locate button resumes it.
    const followUser = useFollowUser(cameraRef)
    // How each corner was measured, index for index with `coordinates`. Null
    // for corners restored from a draft, which kept only the position.
    const cornerFixesRef = useRef<(CornerFix | null)[]>([])
    // A corner waiting on the poor-accuracy question, and whether the user has
    // already chosen to carry on through this weak stretch.
    const [poorCorner, setPoorCorner] = useState<{ coordinate: [number, number]; fix: CornerFix } | null>(null)
    const poorAcceptedRef = useRef(false)
    // The Average sheet, for one careful corner.
    const [showAverage, setShowAverage] = useState(false)
    const gpsAccuracy = useSelector((state: RootState) => state.gpsState.accuracy)
    const restoredCoordsRef = useRef<[number, number][]>([])
    // Which project the points on screen are saved under. A site can be drawn
    // before a project is picked, so the drawing starts life unassigned and
    // moves to the project as soon as one is chosen.
    const draftOwnerRef = useRef(projectId || UNASSIGNED_OWNER)

    const mainMapView = useSelector(
        (state: RootState) => state.displayMapState.mainMapView
    )


    // Points from a previous visit or a killed session. Site areas are walked
    // on foot like intervention boundaries, so the same recovery applies.
    // Drafts belong to a project, so switching the project switches the drawing.
    useEffect(() => {
        const owner = projectId || UNASSIGNED_OWNER
        if (owner === draftOwnerRef.current && coordinates.length > 0) {
            return
        }
        // Picking a project for a drawing that had none keeps the points and
        // just re-files them, rather than wiping work the user can see.
        if (projectId && draftOwnerRef.current === UNASSIGNED_OWNER && coordinates.length > 0) {
            draftOwnerRef.current = owner
            saveDraft('SITE', owner, coordinates)
            clearDraft('SITE', UNASSIGNED_OWNER)
            return
        }
        draftOwnerRef.current = owner
        let savedPoints = readDraft('SITE', owner)
        // A drawing started before a project was picked is adopted by the first
        // project that has none of its own, so closing the map and choosing a
        // project afterwards does not strand it.
        if (savedPoints.length === 0 && owner !== UNASSIGNED_OWNER) {
            const orphaned = readDraft('SITE', UNASSIGNED_OWNER)
            if (orphaned.length > 0) {
                savedPoints = orphaned
                saveDraft('SITE', owner, orphaned)
                clearDraft('SITE', UNASSIGNED_OWNER)
            }
        }
        restoredCoordsRef.current = savedPoints
        cornerFixesRef.current = savedPoints.map(() => null)
        setCoordinates(savedPoints)
        setPolygonComplete(savedPoints.length >= 3)
        if (savedPoints.length > 0) {
            toast.show(`Restored ${savedPoints.length} marked ${savedPoints.length === 1 ? 'point' : 'points'}`, { placement: 'top' })
            frameRestoredPoints()
        }
    }, [projectId])

    useEffect(() => {
        handleCameraViewChange()
    }, [projectBounds])

    // The walkthrough says "mark the corners" until the third one, when the
    // Complete footer appears and it switches to "close the shape".
    useGuideSignal(GUIDE_FACTS.SITE_CORNERS_READY, polygonComplete)


    // Centre on the user once, on the first usable fix.
    //
    // This used to run on every change of currentUserLocation, which the shared
    // GPS watch dispatches about once a second (useLocationPermission keeps
    // distanceInterval at 0 on purpose, so a user standing still still gets
    // updates). Each run started a 1000ms easeTo, so a new camera animation
    // began before the previous one ended and the map was never still:
    // onRegionIsChanging held loadingSite true forever and the mark-point
    // button stayed disabled for the whole session.
    //
    // After the first fix the camera belongs to the user. The locate button is
    // the way back, through recenterRequest below.
    const hasAutoCenteredRef = useRef(false)

    useEffect(() => {
        if (hasAutoCenteredRef.current) return
        if (!currentUserLocation || currentUserLocation[0] === 0) return
        hasAutoCenteredRef.current = true
        // Recentring would undo the framing of a restored boundary, so the map
        // only starts following once the user asks, through the locate button.
        if (restoredCoordsRef.current.length > 0) return
        followUser.follow(currentUserLocation)
    }, [currentUserLocation])

    // An explicit press of the locate button. Unlike the automatic centring it
    // overrides a restored boundary's framing, because the user asked for it.
    useEffect(() => {
        if (!recenterRequest) return
        if (!currentUserLocation || currentUserLocation[0] === 0) return
        hasAutoCenteredRef.current = true
        followUser.follow(currentUserLocation)
    }, [recenterRequest])

    useEffect(() => {
        if (gpsAccuracy > 0 && gpsAccuracy < POOR_ACCURACY_M) {
            poorAcceptedRef.current = false
        }
    }, [gpsAccuracy])

    const handleCameraViewChange = () => {
        // Restored points win over the project bounds: the user needs to see
        // the corners they already walked, not the project as a whole.
        if (restoredCoordsRef.current.length > 0) {
            frameRestoredPoints()
            return
        }
        if (projectBounds.length === 0) {
            return
        }
        if (cameraRef?.current) {
            cameraRef.current.fitBounds(
                [projectBounds[0], projectBounds[1], projectBounds[2], projectBounds[3]],
                { padding: { top: 50, right: 50, bottom: 50, left: 50 }, duration: 1000 },
            )
        }
    }

    const frameRestoredPoints = () => {
        if (!cameraRef?.current || restoredCoordsRef.current.length === 0) {
            return
        }
        try {
            if (restoredCoordsRef.current.length < 2) {
                cameraRef.current.easeTo({ center: restoredCoordsRef.current[0], zoom: 17, duration: 1000 })
                return
            }
            const bounds = bbox({
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: restoredCoordsRef.current },
            } as any)
            cameraRef.current.fitBounds(
                [bounds[0], bounds[1], bounds[2], bounds[3]],
                { padding: { top: 60, right: 60, bottom: 60, left: 60 }, duration: 1000 },
            )
        } catch (error) {
            handleCamera()
        }
    }

    const handleCamera = (force = false) => {
        // Recentring would undo the framing of a restored boundary, so hold the
        // view until the user marks or undoes a point. A deliberate press of
        // the locate button passes force and is honoured either way.
        if (!force && restoredCoordsRef.current.length > 0) {
            return
        }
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

    // The letter the last marked corner is currently wearing. AlphabetMarkers
    // names each pin by its index, so this screen has no stored name for a
    // corner either: removing one renames every pin after it.
    const lastCornerLabel =
        coordinates.length > 0
            ? String.fromCharCode(65 + coordinates.length - 1)
            : ''

    // Undo asks first, as it does on the intervention boundary. A site is
    // walked the same way and this button floats over the map with nothing
    // around it, so a stray tap used to discard a corner silently and with no
    // way back.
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
        saveDraft('SITE', draftOwnerRef.current, updatedCoordinates)
        if (updatedCoordinates.length <= 2) {
            setPolygonComplete(false)
        }
        captureAnalyticsEvent(posthog, AnalyticsEvents.MAP_POLYGON_POINT_UNDONE, {
            surface: 'site',
            point_count: updatedCoordinates.length,
            removed_label: removed ? lastCornerLabel : '',
        })
    }

    // Everything a corner goes through once its coordinate is known. The
    // crosshair reads the map centre, the watch reports where it actually is,
    // and both land here so neither can skip the spacing rule or the draft.
    // Typed as number[] rather than a tuple because getCenter() can hand back
    // a short or empty array, and a tuple type would make the guard dead.
    const commitCoordinate = async (coordinate: number[], fix: CornerFix | null) => {
        if (!coordinate || coordinate.length < 2) {
            return
        }
        const corner = coordinate as [number, number]
        await water.guard(corner, () => addCorner(corner, fix))
    }

    const addCorner = async (corner: [number, number], fix: CornerFix | null) => {
        const checkValidDistance = await checkIsValidMarker(corner, [...coordinates])
        setLineError(checkValidDistance !== 'ok')
        if (checkValidDistance !== 'ok') {
            errorHaptic()
            // A modal, not a toast. A toast in sunlight is a toast nobody
            // read, and the cost of missing it is a site boundary that is
            // quietly one corner short by the time anyone notices.
            setRejectReason(checkValidDistance)
            captureAnalyticsEvent(posthog, AnalyticsEvents.MAP_POLYGON_POINT_REJECTED, {
                surface: 'site',
                reason: checkValidDistance,
                point_count: coordinates.length,
            })
            return
        }
        const updatedCoordinates = [...coordinates, corner]
        cornerFixesRef.current = [...cornerFixesRef.current.slice(0, coordinates.length), fix]
        setCoordinates(updatedCoordinates)
        restoredCoordsRef.current = []
        saveDraft('SITE', draftOwnerRef.current, updatedCoordinates)
        if (coordinates.length >= 2) {
            setPolygonComplete(true)
        }
    }

    const onSelectLocation = async () => {
        if (submitting) return
        setSubmitting(true)
        try {
            // While following, the corner is the latest live reading; otherwise
            // the map centre under the crosshair.
            const point = followUser.readPoint(await mapRef.current.getCenter())
            if (!point) return
            if (point.poor && !poorAcceptedRef.current) {
                setPoorCorner({ coordinate: point.coords, fix: point.fix })
                return
            }
            await commitCoordinate(point.coords, point.fix)
        } finally {
            setSubmitting(false)
        }
    }

    // Place the corner where the watch says it is, then bring the map to it so
    // the crosshair and the recorded corner agree on screen.
    const handleGarminFix = async (coords: [number, number], _point: unknown, deviceName: string | null) => {
        // Following would pull the camera straight back to the phone.
        followUser.stopFollowing()
        cameraRef.current?.easeTo({ center: coords, zoom: 18, duration: 600 })
        await commitCoordinate(coords, { source: 'garmin', accuracy: null, mocked: false, garminDevice: deviceName })
    }

    // The averaged position becomes the next corner at once, like a Garmin
    // fix: every mark here is a corner, with no pin to confirm afterwards. Same
    // road as a tapped corner, so the spacing rule and the draft still apply.
    const handleUseAverage = async (result: AveragedPosition) => {
        setShowAverage(false)
        const fix = averagedFix(result)
        // While following, the camera is already on the person. Otherwise bring
        // the corner into view, or it lands off screen and reads as nothing done.
        if (!followUser.following) {
            cameraRef.current?.easeTo({ center: result.coords, duration: 600 })
        }
        // Averaging leaves weak readings out, so this is rare, but a wide
        // scatter can still give a loose result.
        if (fix.accuracy !== null && fix.accuracy >= POOR_ACCURACY_M && !poorAcceptedRef.current) {
            setPoorCorner({ coordinate: result.coords, fix })
            return
        }
        await commitCoordinate(result.coords, fix)
    }


    // Reports why rather than just whether, and says nothing to the user
    // itself. The caller owns the message, because it is the caller that
    // knows a refusal here means the corner was not recorded at all.
    //
    // It also stops at the first violation. It used to carry on through the
    // whole list firing a toast and a haptic per offending corner, so marking
    // on top of an existing point could buzz and stack several toasts for one
    // press.
    const checkIsValidMarker = async (centerCoordinates: number[], coords: any): Promise<CornerCheck> => {
        try {
            for (const oneMarker of coords) {
                const distanceInMeters = distanceCalculator(
                    [centerCoordinates[1], centerCoordinates[0]],
                    [oneMarker[1], oneMarker[0]],
                    'meters',
                );
                if (distanceInMeters < 0.1) {
                    return 'too_close'
                }
            }
            return 'ok';
        } catch (error) {
            // Changed 2026-11-02: this used to return true and accept the
            // corner. A distance it could not measure is not a distance it
            // checked, so accepting was the wrong default, and it is now the
            // same refusal the intervention boundary already gave.
            return 'error'
        }

    };

    const makeComplete = async () => {
        const finalCoordinates = [...coordinates, coordinates[0]];
        const data = makeInterventionGeoJson('Polygon', finalCoordinates, '')
        const summary = summarizeCornerFixes(cornerFixesRef.current, getUserLocation().precise, Date.now())
        setGeometry(data.geoJSON, summary?.provenance ?? null)
    }



    // Panning away from a rejected corner clears the error, which is what
    // re-enables the button. It no longer touches any loading flag: camera
    // movement is not work the user is waiting on.
    const onRegionDidChange = async () => {
        setLineError(false)
    }


    return (
        <View style={styles.containerSite}>
            <TouchableOpacity style={styles.closeWrapperSite} onPress={close}>
                <CloseIcon fill={mainMapView === 'SATELLITE' ? Colors.WHITE : Colors.TEXT_COLOR} stroke={mainMapView === 'SATELLITE' ? Colors.WHITE : Colors.TEXT_COLOR} />
            </TouchableOpacity>
            {coordinates.length > 0 && <TouchableOpacity style={styles.undoButtonSite} onPress={handlePreviousPoint}>
                <Text style={styles.undoLabelSite}>{i18next.t('label.previous_point')}</Text>
                <Icon
                    name="undo-alt"
                    size={16}
                    color={Colors.GRAY_DARK}
                />
            </TouchableOpacity>}
            <View style={styles.gpsChipRowSite} pointerEvents="box-none">
                <GpsStatusChip onPress={() => setShowGpsInfo(true)} />
            </View>
            <GuideTarget id={GUIDE_TARGETS.SITE_MAP} style={styles.mapSite}>
            <Map
                style={styles.mapFillSite}
                ref={mapRef}
                logo={false}
                onDidFinishLoadingMap={handleCameraViewChange}
                onRegionDidChange={onRegionDidChange}
                attribution={false}
                mapStyle={mainMapView === 'SATELLITE' ? SatelliteLayer : MapStyle}>
                <Camera
                    ref={cameraRef}
                    trackUserLocation={followUser.trackUserLocation}
                    onTrackUserLocationChange={followUser.onTrackUserLocationChange}
                />
                <AccurateUserLocation minDisplacement={1} />
                <LineMarker coordinates={coordinates} />
                <AlphabetMarkers coordinates={coordinates} />
            </Map>
            </GuideTarget>
            <SatelliteIconWrapper />
            <GarminGpsButton
                onFix={handleGarminFix}
                origin={
                    currentUserLocation && currentUserLocation[0] !== 0
                        ? [currentUserLocation[0], currentUserLocation[1]]
                        : null
                }
                bottom={scaleSize(270)}
            />
            {/* The same bar as the tree screen. With no pin here, it shows the
                live GPS the next corner and the Average sheet read from. */}
            <PinAccuracyBar
                source="gps"
                accuracy={gpsAccuracy > 0 ? gpsAccuracy : null}
                onAverage={() => setShowAverage(true)}
                style={styles.pinBarSite}
            />
            {polygonComplete && (
                <GuideTarget id={GUIDE_TARGETS.SITE_FOOTER} style={styles.btnFooterSite}>
                    <CustomButton
                        label="Complete"
                        containerStyle={styles.btnWrapperSite}
                        pressHandler={makeComplete}
                        wrapperStyle={styles.borderWrapperSite}
                        labelStyle={styles.highlightLabelSite}
                    />
                    <CustomButton
                        label="Continue"
                        containerStyle={styles.btnWrapperSite}
                        pressHandler={onSelectLocation}
                        wrapperStyle={styles.opaqueWrapperSite}
                        labelStyle={styles.normalLabelSite}
                    />
                </GuideTarget>
            )}
            {!polygonComplete && (
                <CustomButton
                    label={`${i18next.t('label.select_location_continue')}`}
                    containerStyle={styles.btnContainerSite}
                    pressHandler={onSelectLocation}
                    disable={submitting || lineError}
                    loading={submitting}
                />
            )}
            <ActiveMarkerIcon />
            <UserlocationMarker stopAutoFocus active={followUser.following} onLocate={() => setRecenterRequest(n => n + 1)} />
            {/* Named, because "the last point" means nothing to somebody
                looking at a map of lettered pins, and the letter is what they
                will be looking for when they check the shape afterwards. */}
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
                        : "This corner sits on top of one you already marked, so it was not saved. Move a step and mark it again."
                }
                primaryBtnText={"OK"}
                onPressPrimaryBtn={() => setRejectReason(null)}
                showSecondaryButton={false}
            />
            {water.modal}
            <InfoModal isVisible={showGpsInfo} toggleModal={setShowGpsInfo} />
            <AveragePositionModal
                visible={showAverage}
                onCancel={() => setShowAverage(false)}
                onUse={handleUseAverage}
            />
        </View>
    )
}

export default SiteCreationMap

const styles = StyleSheet.create({
    containerSite: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: Colors.BACKDROP_COLOR,
        zIndex: 1
    },
    closeWrapperSite: {
        width: 20,
        height: 20,
        position: "absolute",
        left: 20,
        top: 30,
        zIndex: 10
    },
    // GuideTarget renders a plain View around the map: the flex has to sit on
    // the wrapper, with the Map itself filling it.
    mapSite: {
        flex: 1,
        alignSelf: 'stretch',
        borderTopLeftRadius: 0,
        borderTopRightRadius: 0,
        overflow: 'hidden'
    },
    mapFillSite: {
        flex: 1,
    },

    btnFooterSite: {
        position: 'absolute',
        bottom: 20,
        width: '100%',
        height: 70,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },

    btnContainerSite: {
        position: 'absolute',
        bottom: 20,
        width: '100%',
        height: 70
    },
    // Just above the footer (70 tall, 20 from the bottom), centred so it
    // clears the locate and satellite buttons on the right.
    pinBarSite: {
        position: 'absolute',
        bottom: 98,
    },
    btnWrapperSite: {
        flex: 1,
        height: '100%',
    },
    pointWrapperSite: {
        position: 'absolute',
        bottom: 90,
        width: '100%',
        height: 70
    },
    pointButtonSite: {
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
    borderWrapperSite: {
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
    opaqueWrapperSite: {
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
    highlightLabelSite: {
        fontSize: Typography.FONT_SIZE_16,
        color: Colors.PRIMARY_DARK,
        fontFamily: Typography.FONT_FAMILY_BOLD
    },
    normalLabelSite: {
        fontSize: Typography.FONT_SIZE_16,
        color: Colors.WHITE,
        textAlign: 'center',
        fontFamily: Typography.FONT_FAMILY_BOLD
    },
    // 44 points tall, the smallest target a thumb can be asked to hit
    // reliably. It was 30, floating over the map with nothing around it, and
    // it removed a corner on the first tap with no way back.
    // Below the close and undo buttons, which share the top row.
    gpsChipRowSite: {
        position: 'absolute',
        top: 84,
        left: 0,
        right: 0,
        alignItems: 'center',
        zIndex: 10,
    },
    undoButtonSite: {
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 12,
        backgroundColor: Colors.WHITE,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: Colors.GRAY_LIGHT,
        position: 'absolute',
        right: 10,
        top: 30,
        zIndex: 10
    },
    undoLabelSite: {
        fontSize: Typography.FONT_SIZE_12,
        fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
        marginRight: 5,
        color: Colors.TEXT_LIGHT,
    }
})
