import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import React, { useEffect, useRef, useState } from 'react'
import { Map, Camera, CameraRef, MapRef, UserLocation } from '@maplibre/maplibre-react-native'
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
import { TourTarget } from '@wrack/react-native-tour-guide'
import useCreateSiteTour from 'src/hooks/useCreateSiteTour'
import { useTourAction } from 'src/hooks/useTourController'
import { SITE_TOUR_STEPS, SITE_TOUR_TARGETS } from 'src/utils/tour/createSiteTour'
import AlertModal from '../common/AlertModal'
import { usePostHog } from 'posthog-react-native'
import { captureAnalyticsEvent, AnalyticsEvents } from 'src/utils/analytics'
import useWaterCheck from 'src/hooks/useWaterCheck'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')

// Draft owner for a site drawn before a project was picked.
const UNASSIGNED_OWNER = 'unassigned-site'

// Why a corner was refused. Mirrors PolygonMarkerMap: 'too_close' is the
// surveyor's to fix by moving a step, 'error' is not theirs at all.
type CornerCheck = 'ok' | 'too_close' | 'error'


interface Props {
    setGeometry: (d: any) => void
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
    const { advanceIfOn } = useCreateSiteTour()

    const cameraRef = useRef<CameraRef>(null)
    const mapRef = useRef<MapRef>(null)
    const water = useWaterCheck(mapRef)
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

    // The walkthrough's "mark a corner" step is released by the third corner,
    // not the first: Complete only exists once a polygon is possible, so the
    // next step would otherwise have nothing to point at. A restored draft
    // arrives already complete, which skips the step, and that is right.
    useEffect(() => {
        if (polygonComplete) {
            advanceIfOn(SITE_TOUR_STEPS.MARK)
        }
    }, [polygonComplete, advanceIfOn])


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
        handleCamera()
    }, [currentUserLocation])

    // An explicit press of the locate button. Unlike the automatic centring it
    // overrides a restored boundary's framing, because the user asked for it.
    useEffect(() => {
        if (!recenterRequest) return
        if (!currentUserLocation || currentUserLocation[0] === 0) return
        hasAutoCenteredRef.current = true
        handleCamera(true)
    }, [recenterRequest])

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
    const commitCoordinate = async (coordinate: number[]) => {
        if (!coordinate || coordinate.length < 2) {
            return
        }
        const corner = coordinate as [number, number]
        await water.guard(corner, () => addCorner(corner))
    }

    const addCorner = async (corner: [number, number]) => {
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
            const centerCoordinates = await mapRef.current.getCenter()
            await commitCoordinate(centerCoordinates)
        } finally {
            setSubmitting(false)
        }
    }

    // Place the corner where the watch says it is, then bring the map to it so
    // the crosshair and the recorded corner agree on screen.
    const handleGarminFix = async (coords: [number, number]) => {
        cameraRef.current?.easeTo({ center: coords, zoom: 18, duration: 600 })
        await commitCoordinate(coords)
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
        advanceIfOn(SITE_TOUR_STEPS.COMPLETE)
        setGeometry(data.geoJSON)
    }

    // Continue (another corner) sits in the same spotlight as Complete, so the
    // only ambiguous press on that step is the backdrop. Closing the shape is
    // what the step asks for.
    useTourAction(SITE_TOUR_STEPS.COMPLETE, makeComplete)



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
                <Text style={styles.undoLabelSite}>Previous Point</Text>
                <Icon
                    name="undo-alt"
                    size={16}
                    color={Colors.GRAY_DARK}
                />
            </TouchableOpacity>}
            <TourTarget id={SITE_TOUR_TARGETS.MAP} style={styles.mapSite}>
            <Map
                style={styles.mapFillSite}
                ref={mapRef}
                logo={false}
                onDidFinishLoadingMap={handleCameraViewChange}
                onRegionDidChange={onRegionDidChange}
                attribution={false}
                mapStyle={mainMapView === 'SATELLITE' ? SatelliteLayer : MapStyle}>
                <Camera ref={cameraRef} />
                <UserLocation heading minDisplacement={1} />
                <LineMarker coordinates={coordinates} />
                <AlphabetMarkers coordinates={coordinates} />
            </Map>
            </TourTarget>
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
            {polygonComplete && (
                <TourTarget id={SITE_TOUR_TARGETS.FOOTER} style={styles.btnFooterSite}>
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
                </TourTarget>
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
            <UserlocationMarker stopAutoFocus onLocate={() => setRecenterRequest(n => n + 1)} />
            {/* Named, because "the last point" means nothing to somebody
                looking at a map of lettered pins, and the letter is what they
                will be looking for when they check the shape afterwards. */}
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
    // The tour wraps the map so the user can still pan inside the spotlight,
    // and TourTarget renders a plain View: the flex has to sit on the wrapper,
    // with the Map itself filling it.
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
