import React, { useEffect, useState } from 'react'
import { FlashList } from '@shopify/flash-list'
import { scaleSize } from 'src/utils/constants/mixins'
import ManageSpeciesHeader from './ManageSpeciesHeader'
import EmptyManageSpeciesList from './EmptyManageSpeciesList'
import { IScientificSpecies } from 'src/types/interface/app.interface'
import { SpecieCard } from './ManageSpeciesCard'
import { useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { useDispatch, useSelector } from 'react-redux'
import { updateUserPojectSpecies, updateUserSpeciesadded } from 'src/store/slice/appStateSlice'
import { getUserAllSpeceis, getUserProjectSpecies, getUserSpecies } from 'src/api/api.fetch'
import useManageScientificSpecies from 'src/hooks/realm/useManageScientificSpecies'
import { RootState } from 'src/store'
import { RefreshControl } from 'react-native'
import { GUIDE_FACTS } from 'src/guide/guides'
import { useGuideSignal } from 'src/guide/guideStore'


const cardSize = scaleSize(60)

interface Props {
  toggleFavSpecies: (item: IScientificSpecies, status: boolean) => void
  userFavSpecies: IScientificSpecies[]
  isManageSpecies: boolean
  currentProjectUid: string
  handleSpeciesPress: (item: IScientificSpecies, onlyProjectSpecies: boolean) => void
}

const ManageSpeciesHome = (props: Props) => {
  const {
    toggleFavSpecies,
    userFavSpecies,
    isManageSpecies,
    handleSpeciesPress,
    currentProjectUid
  } = props
  const [loading, setLoading] = useState(false)
  const [onlyProjectSpecies, setOnlyProjectSpecies] = useState(true)
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const dispatch = useDispatch()
  const { addUserSpecies } = useManageScientificSpecies()
  const { isLoggedIn, userProjectSpecies } = useSelector((state: RootState) => state.appState)
  const { currentProject } = useSelector((state: RootState) => state.projectState)
  const showProjectFilter = isLoggedIn && !!currentProject.projectId
  // Whether the list really is the project's species. The switch starts on,
  // but it is only drawn (and only filters) when signed in with a project.
  // Signed out, or with no project, the list is the user's own favourites, and
  // passing the raw switch value made every card read as a project species:
  // a tap said "Project species can't be edited here" and the remove button
  // was hidden, with no switch on screen to turn off.
  const showingProjectSpecies = showProjectFilter && onlyProjectSpecies
  // The species walkthrough explains this switch only where it is drawn.
  useGuideSignal(GUIDE_FACTS.SPECIES_FILTER_SHOWN, showProjectFilter)

  useEffect(() => {
    if (isLoggedIn) {
      syncUserSpecies()
    }
  }, [])

  const handleNav = () => {
    navigation.navigate('SpeciesSearch', { manageSpecies: isManageSpecies })
  }


  const syncUserSpecies = async () => {
    setLoading(true)
    try {
      const { responseData, responseError } = await getUserAllSpeceis(currentProjectUid)
      if (responseError) {
        // Keep the species already saved on the phone.
        setLoading(false)
        return
      }
      const normalizedSpecies: IScientificSpecies[] = (responseData ?? []).map((specie) => ({
        guid: specie.scientificSpecies,
        scientificName: specie.scientificName || '',
        aliases: specie.aliases || '',
        image: specie.image || '',
        description: specie.description || '',
        specieId: specie.id || '',
        isUserSpecies: true,
        isUploaded: true,
        isUpdated: true,
      }))
      dispatch(updateUserPojectSpecies(normalizedSpecies))
      setLoading(false)
    } catch (error) {
      console.error('Error syncing user species:', error)
      setLoading(false)
    }
  }



  const handleRemoveFav = (item: IScientificSpecies) => {
    toggleFavSpecies(item, false)
  }

  const renderSpecieCard = (item: IScientificSpecies, onlyProjectSpecies: boolean, index: number) => {
    return (
      <SpecieCard
        item={item}
        onPressSpecies={() => { handleSpeciesPress(item, onlyProjectSpecies) }}
        actionName={''}
        onlyProjectSpecies={onlyProjectSpecies}
        // The walkthrough points at the top card, so only that one registers as
        // a tour target. Target ids are unique per screen.
        isTourTarget={index === 0}
        // Mirrors the rule in ManageSpeciesView.handleSpeciesPress: only there
        // does a press open the species for editing.
        editable={isManageSpecies && !onlyProjectSpecies && item.guid !== 'unknown'}
        handleRemoveFavorite={handleRemoveFav} isSelectSpecies={false} />
    )
  }

  const handleToggleProjectSpecies = (value: boolean) => {
    setOnlyProjectSpecies(value)
  }

  const displayedSpecies = showingProjectSpecies
    ? userProjectSpecies
    : userFavSpecies
  console.log('displayedSpecies', displayedSpecies)
  return (
    <FlashList
      data={displayedSpecies}
      renderItem={({ item, index }) => renderSpecieCard(item, showingProjectSpecies, index)}
      estimatedItemSize={cardSize}
      ListHeaderComponent={
        <ManageSpeciesHeader
          openSearchModal={handleNav}
          showProjectFilter={showProjectFilter}
          onlyProjectSpecies={onlyProjectSpecies}
          onToggleProjectSpecies={handleToggleProjectSpecies}
          isFetching={loading}
        />
      }
      ListEmptyComponent={<EmptyManageSpeciesList />}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={syncUserSpecies}
        />}
    />
  )
}

export default ManageSpeciesHome
