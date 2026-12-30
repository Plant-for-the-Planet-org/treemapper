import { StyleSheet } from 'react-native'
import React, { useEffect, useMemo, useRef } from 'react'
import { Map, Camera, CameraRef, MapRef, useCurrentPosition } from '@maplibre/maplibre-react-native'
import AccurateUserLocation from 'src/components/map/AccurateUserLocation'
import { useDispatch, useSelector } from 'react-redux'
import { RootState } from 'src/store'
import { useQuery, useRealm } from '@realm/react'
import { RealmSchema } from 'src/types/enum/db.enum'
import { makeInterventionGeoJson } from 'src/utils/helpers/interventionFormHelper'
import { InterventionData } from 'src/types/interface/slice.interface'
import MapMarkers from './MapMarkers'
import { updateActiveIndex, updateActiveInterventionIndex, updateAdjacentIntervention, updateSelectedIntervention, updateShowOverlay } from 'src/store/slice/displayMapSlice'
import { scaleSize } from 'src/utils/constants/mixins'
import { updateMapBounds } from 'src/store/slice/mapBoundSlice'
import bbox from '@turf/bbox'
import SiteMapSource from './SiteMapSource'
import SiteGridSource from './SiteGridSource'
import useSiteGrids, { useUserGridCell } from 'src/hooks/useSiteGrids'
import PolygonShapeSource from './PolygonShapeSource'
import { filterToTime } from 'src/utils/helpers/appHelper/dataAndTimeHelper'
import MapMarkersOverlay from './MapMarkersOverlay'
import { findTouchingIds } from 'src/utils/map/touchingFeatures'
import SatelliteLayer from 'assets/mapStyle/satelliteView'
import { useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { RootStackParamList } from 'src/types/type/navigation.type'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const MapStyle = require('assets/mapStyle/mapStyleOutput.json')

interface Props {
  // Bumped by the locate button. The camera no longer follows every GPS tick,
  // so this is the only thing that re-centres after the first fix.
  recenterRequest?: number
}

const DisplayMap = ({ recenterRequest = 0 }: Props) => {
  const realm = useRealm()
  const currentUserLocation = useSelector(
    (state: RootState) => state.gpsState.user_location,
  )
  const locationPermissionStatus = useSelector(
    (state: RootState) => state.gpsState.permission_status,
  )
  const { type: userType } = useSelector(
    (state: RootState) => state.userState,
  )

  const MapBounds = useSelector((state: RootState) => state.mapBoundState)
  const { onlyRemeasurement, mainMapView, selectedIntervention, activeIndex, adjacentIntervention, showOverlay, activeInterventionIndex, interventionFilter, selectedFilters } = useSelector(
    (state: RootState) => state.displayMapState,
  )
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const dispatch = useDispatch()
  const cameraRef = useRef<CameraRef>(null)
  const mapRef = useRef<MapRef>(null)
  const initialPosition = useCurrentPosition()
  const gridSites = useSiteGrids()
  const showSiteGrid = useSelector((state: RootState) => state.appState.showSiteGrid !== false)
  // Same source as the "You are in" chip, so the highlighted cell and the chip
  // always agree.
  const currentCell = useUserGridCell(gridSites)
  const interventionData = useQuery<InterventionData>(
    RealmSchema.Intervention,
    data => {
      return data.filtered('is_complete==true')
    },
  )


  const handleGeoJSONData = () => {
    const dateFilter = filterToTime(interventionFilter)
    const filterData = interventionData.filter(el => el.intervention_date >= dateFilter && selectedFilters.includes(el.intervention_key)).filter(el => {
      if (onlyRemeasurement) {
        return el.remeasurement_required === true
      }
      return el
    })

    const feature = filterData.map((el: InterventionData) => {
      const result = makeInterventionGeoJson(
        el.location.type,
        JSON.parse(el.location.coordinates),
        el.intervention_id,
        {
          key: (el.remeasurement_required) || (el.remeasurement_required) ? 'remeasurement' : el.intervention_key,
          site: el.entire_site,
        }
      )
      return result.geoJSON
    })
    let f = feature

    if (interventionFilter === 'none') {
      f = []
    }
    return [...f]
  }

  // The GPS redraws this screen about once a second, so read the records only
  // when they or the filters change.
  const mapGeoJSON = useMemo(
    () => ({ type: 'FeatureCollection', features: handleGeoJSONData() }),
    [interventionData, interventionFilter, selectedFilters, onlyRemeasurement],
  )

  const selectedData = useMemo<InterventionData | null>(
    () => (selectedIntervention ? JSON.parse(selectedIntervention) : null),
    [selectedIntervention],
  )

  useEffect(() => {
    if (cameraRef?.current !== null) {
      handleCameraViewChange()
    }
  }, [MapBounds])


  // Centre on the user once, on the first usable fix.
  //
  // This used to run on every change of currentUserLocation, which the shared
  // GPS watch dispatches about once a second (distanceInterval is 0 on
  // purpose, see useLocationPermission). Each tick started a new easeTo, so
  // any pan the user made was pulled back to their position within a second.
  // After the first fix the camera belongs to the user; the locate button is
  // the way back, through recenterRequest below.
  const hasAutoCenteredRef = useRef(false)

  useEffect(() => {
    if (hasAutoCenteredRef.current || !cameraRef.current) return
    if (!currentUserLocation || currentUserLocation[0] === 0) return
    hasAutoCenteredRef.current = true
    handleCamera()
  }, [currentUserLocation])

  // An explicit press of the locate button.
  useEffect(() => {
    if (!recenterRequest || !cameraRef.current) return
    hasAutoCenteredRef.current = true
    handleCamera()
  }, [recenterRequest])

  // Maplibre's own position stream, used only as a seed before the app's GPS
  // watch has a fix. It is continuous too, so it must stop once centred.
  useEffect(() => {
    if (hasAutoCenteredRef.current) return
    if (!initialPosition || !cameraRef.current) return
    if (currentUserLocation?.[0] === 0 && MapBounds.bounds.length === 0) {
      hasAutoCenteredRef.current = true
      cameraRef.current.easeTo({
        center: [initialPosition.coords.longitude, initialPosition.coords.latitude],
        zoom: 15,
        duration: 1000,
      })
    }
  }, [initialPosition])

  const handleCamera = () => {
    if (currentUserLocation && currentUserLocation.length > 0 && currentUserLocation[0] === 0) {
      return
    }
    cameraRef.current.easeTo({
      center: [...currentUserLocation],
      zoom: 15,
      duration: 1000,
    })
  }

  const handleCameraViewChange = () => {
    const { bounds, key } = MapBounds


    if (key === 'DISPLAY_MAP') {
      // Use the bounding box to fit the entire polygon area
      // bounds format: [minLon, minLat, maxLon, maxLat]
      cameraRef.current.fitBounds(
        [bounds[0], bounds[1], bounds[2], bounds[3]],
        { padding: { top: 10, right: 10, bottom: 10, left: 10 }, duration: 1000 },
      )
    } else {
      handleCamera()
    }
  }


  useEffect(() => {
    if (showOverlay) {
      handleActiveInterventionChange()
    }
  }, [showOverlay, activeInterventionIndex])

  const handleShapePress = (id: string, isPlot: boolean) => {
    if (isPlot) {
      navigation.navigate('PlotDetails', { id })
      return
    }
    if (!id || id === selectedData?.intervention_id) {
      return
    }
    if (showOverlay) {
      const index = adjacentIntervention.findIndex(el => el.intervention_id === id)
      if (index !== -1) {
        dispatch(updateActiveInterventionIndex(index))
        return
      }
    } else if (selectedData && selectedData.intervention_type !== 'single-tree-registration') {
      // The trees of a record are open. A tap that just misses a tree must not
      // switch to a neighbour.
      return
    }
    selectIntervention(id)
  }

  const selectIntervention = (id: string) => {
    const intervention = realm.objectForPrimaryKey<InterventionData>(
      RealmSchema.Intervention,
      id,
    )
    if (!intervention) {
      return
    }
    const { geoJSON } = makeInterventionGeoJson(intervention.location_type, JSON.parse(intervention.location.coordinates), intervention.intervention_id)
    const isSingleTree = intervention.intervention_type === 'single-tree-registration'
    dispatch(updateAdjacentIntervention(isSingleTree ? [] : getTouchingInterventions(intervention)))
    if (isSingleTree) {
      dispatch(updateShowOverlay(false))
    }
    dispatch(updateMapBounds({ bounds: bbox(geoJSON), key: 'DISPLAY_MAP' }))
    dispatch(updateSelectedIntervention(JSON.stringify(intervention)))
  }

  // The cards at the bottom: the tapped record first, then the ones it overlaps
  // or touches, so the user can pick the right one of a stack.
  const getTouchingInterventions = (intervention: InterventionData): InterventionData[] => {
    const touching = intervention.entire_site
      ? []
      : findTouchingIds(intervention.intervention_id, mapGeoJSON.features.filter(el => !el.properties?.site))
        .map(id => realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, id))
        .filter(Boolean)
    return JSON.parse(JSON.stringify([intervention, ...touching]))
  }

  const handleActiveInterventionChange = () => {
    const intervention = adjacentIntervention[activeInterventionIndex];
    if (!intervention?.location_type) {
      return
    }
    const { geoJSON } = makeInterventionGeoJson(intervention.location_type, JSON.parse(intervention.location.coordinates), intervention.intervention_id)
    dispatch(updateMapBounds({ bounds: bbox(geoJSON), key: 'DISPLAY_MAP' }))
    dispatch(updateSelectedIntervention(JSON.stringify(intervention)))
  }


  const handleMarkerPress = (i: number) => {
    dispatch(updateActiveIndex(i))
  }


  const renderMapMarkers = () => {
    if (selectedData) {
      if (!showOverlay) {
        return (
          <MapMarkers
            sampleTreeData={selectedData.sample_trees}
            hasSampleTree={selectedData.has_sample_trees}
            activeIndex={activeIndex}
            showActive
            onMarkerPress={handleMarkerPress}
          />
        );
      } else {
        return (
          <MapMarkersOverlay
            sampleTreeData={selectedData.sample_trees}
            hasSampleTree={selectedData.has_sample_trees}
          />
        );
      }
    }
    return null;
  };

  return (
    <Map
      style={styles.map}
      logo={false}
      compassPosition={{ bottom: scaleSize(300), right: scaleSize(28) }}
      attribution={false}
      onDidFinishLoadingMap={() => {
        setTimeout(() => {
          handleCameraViewChange()
        }, 500);
      }}
      ref={mapRef}
      mapStyle={mainMapView === 'SATELLITE' ? SatelliteLayer : MapStyle}
    >
      <Camera ref={cameraRef} maxZoom={17} />
      {locationPermissionStatus === 'granted' && (
        <AccurateUserLocation />
      )}
      <PolygonShapeSource
        geoJSON={mapGeoJSON}
        selectedId={selectedData?.intervention_id}
        onShapeSourcePress={handleShapePress}
      />
      <SiteMapSource isSatellite={mainMapView === 'SATELLITE'} />
      {showSiteGrid && (
        <SiteGridSource
          sites={gridSites}
          current={currentCell ? { siteUid: currentCell.siteUid, label: currentCell.label } : null}
        />
      )}
      {renderMapMarkers()}
    </Map>
  );
}

export default DisplayMap

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    flex: 1,
    alignSelf: 'stretch',
  },
})
