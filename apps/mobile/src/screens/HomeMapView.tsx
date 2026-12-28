import { StyleSheet, View } from 'react-native'
import React, { useEffect, useState } from 'react'
import DisplayMap from 'src/components/map/DisplayMap'
import HomeHeader from 'src/components/home/HomeHeader'
import FilterModal from 'src/components/home/FilterModal'
import ProjectModal from 'src/components/home/ProjectModal'
import UserlocationMarker from 'src/components/map/UserlocationMarker'
import CarouselModal from 'src/components/carousel/CarouselModal'
import { useSelector } from 'react-redux'
import { RootState } from 'src/store'
import CarouselHeader from 'src/components/carousel/CarouselHeader'
import SatelliteIconWrapper from 'src/components/map/SatelliteIconWrapper'
import SiteGridOverlay from 'src/components/map/SiteGridOverlay'
import { StatusBar } from 'expo-status-bar'
import MapAttribution from 'src/components/common/MapAttribution'
import { SafeAreaView } from 'react-native-safe-area-context'
import PatrolSyncTile from 'src/components/patrol/PatrolSyncTile'
import DueFilterChip from 'src/remeasurement/DueFilterChip'
import useRemeasurement from 'src/remeasurement/useRemeasurement'
import useNotifications from 'src/notifications/useNotifications'
import { getMobileHealth } from 'src/api/api.fetch'
const HomeMapView = () => {

  useRemeasurement()
  useNotifications()
  const [showFilterModal, setShowFilterModal] = useState(false)
  const [showProjectModal, setShowProjectModal] = useState(false)
  const [recenterRequest, setRecenterRequest] = useState(0)
  const { showCarousel, mainMapView } = useSelector(
    (state: RootState) => state.displayMapState,
  )
  const userType = useSelector(
    (state: RootState) => state.userState.type,
  )



  const toggleFilterModal = () => {
    setShowFilterModal(!showFilterModal)
  }

  const toggleProjectModal = () => {
    setShowProjectModal(!showProjectModal)
  }


  return (
    <View style={[styles.container]}>
      <StatusBar style={mainMapView === 'SATELLITE' ? 'light' : 'dark'} />
      {showCarousel ? (
        <CarouselHeader />
      ) : (
        <HomeHeader
          toggleFilterModal={toggleFilterModal}
          toggleProjectModal={toggleProjectModal}
        />
      )}
      <DisplayMap recenterRequest={recenterRequest} />
      <SatelliteIconWrapper />
      <SiteGridOverlay hideChip={showCarousel} />
      {!showCarousel && <DueFilterChip />}
      {!showCarousel && <PatrolSyncTile />}
      <UserlocationMarker low stopAutoFocus={true} onLocate={() => setRecenterRequest(n => n + 1)} />
      <FilterModal
        isVisible={showFilterModal}
        toggleModal={toggleFilterModal}
      />
      <ProjectModal
        isVisible={showProjectModal}
        toggleModal={toggleProjectModal}
      />
      {showCarousel && <CarouselModal />}
      <MapAttribution />
    </View>
  )
}

export default HomeMapView

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
})
