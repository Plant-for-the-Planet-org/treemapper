import { Pressable, StyleSheet, View } from 'react-native'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import HamburgerIcon from 'assets/images/svg/HamburgerIcon.svg'
import FilterMapIcon from 'assets/images/svg/FilterMapIcon.svg'
import HomeMapIcon from 'assets/images/svg/HomeMapIcon.svg'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { useDispatch, useSelector } from 'react-redux'
import store, { RootState } from 'src/store'
import { getMobileInterventions, getUserSpecies } from 'src/api/api.fetch'
import { convertInventoryToIntervention, getExtendedPageParam } from 'src/utils/helpers/interventionHelper/legacyInventoryIntervention'
import useInterventionManagement from 'src/hooks/realm/useInterventionManagement'
import { updateNewIntervention, updateProjectProgress, updateProjectsToFetch, updateServerIntervention, updateUnfinishedScan, updateUserSpeciesadded } from 'src/store/slice/appStateSlice'
import { downloadProject, scanNewest } from 'src/utils/helpers/interventionHelper/recordDownload'
import useManageScientificSpecies from 'src/hooks/realm/useManageScientificSpecies'
import useLogManagement from 'src/hooks/realm/useLogManagement'
import { refreshSession } from 'src/api/sessionManager'
import useAppStartup from 'src/hooks/useAppStartup'
import useDeviceRegistration from 'src/hooks/useDeviceRegistration'
import SyncIntervention from '../intervention/SyncIntervention'
import { Colors } from 'src/utils/constants'
import { SCALE_24 } from 'src/utils/constants/spacing'
import SpeciesSync from '../common/SpeciesSync'
import UnreadBadge from '../notifications/UnreadBadge'
import NetInfo from "@react-native-community/netinfo";
import { getMobileUserDetails } from '../../api/api.fetch'
import { updateUserDetails } from '../../store/slice/userStateSlice'
import ProjectInviteModal from './DeepLinkModal'
import DomainJoinModal from './DomainJoinModal'
import SyncMonitoringPlot from '../monitoringPlot/SyncMonitoringPlot'
import GuideTarget from 'src/components/guide/GuideTarget'
import { GUIDE_FACTS, GUIDE_TARGETS } from 'src/guide/guides'
import { useGuideSignal } from 'src/guide/guideStore'
import useAppMode from 'src/hooks/useAppMode'
import useGoneProjects from 'src/hooks/useGoneProjects'

interface Props {
  toggleFilterModal: () => void
  toggleProjectModal: () => void
}

const HomeHeader = (props: Props) => {
  // Self-triggers: registers the device once after login and on every foreground.
  useDeviceRegistration()
  const { toggleFilterModal, toggleProjectModal } = props
  useAppStartup()
  const { addNewIntervention, interventionExists } = useInterventionManagement()
  const newestScan = useRef<Promise<boolean> | null>(null)
  const isFetchingJoined = useRef(false)
  const isBackfilling = useRef(false)
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const userType = useSelector((state: RootState) => state.userState.type)
  const currentProjectId = useSelector(
    (state: RootState) => state.projectState.currentProject.projectId,
  )
  // The tree walkthroughs open on "pick a project" until one is chosen. A
  // signed-out user has no picker (see below) and records without a project.
  useGuideSignal(GUIDE_FACTS.PROJECT_READY, Boolean(currentProjectId) || !userType)
  const [tokenValid, setTokenValid] = useState<boolean>(false)
  const { serverInterventionAdded, isLoggedIn, expiringAt } = useSelector((state: RootState) => state.appState)
  const { addNewLog } = useLogManagement()
  // The map filter (by type and date) is a Full view tool.
  const { isSimple } = useAppMode()

  const { isSyncing } = useSelector(
    (state: RootState) => state.syncState,
  )
  const dispatch = useDispatch()

  const openHomeDrawer = () => {
    navigation.navigate('HomeSideDrawer')
  }


  useEffect(() => {
    const isExpired = hasTimestampExpiredOrCloseToExpiry(expiringAt);
    if (expiringAt && isExpired) {
      refreshUser()
      setTokenValid(false)
    } else {
      setTokenValid(true)
    }
  }, [isLoggedIn, expiringAt])

  useEffect(() => {
    if (!tokenValid) {
      return;
    }

    if (userType !== '' && !serverInterventionAdded && !isSyncing && isLoggedIn) {
      addMobileServerIntervention()
    }
  }, [userType, serverInterventionAdded, isSyncing, expiringAt, isLoggedIn, tokenValid])

  useEffect(() => {
    if (isLoggedIn) {
      syncUserDetails()
    }
  }, [isLoggedIn])

  // Once the initial backfill is done, re-check the server for newly created
  // interventions every time the Home screen regains focus. This keeps the
  // mobile app in sync with interventions added on web without needing a
  // logout/login.
  useFocusEffect(
    useCallback(() => {
      if (
        tokenValid &&
        isLoggedIn &&
        serverInterventionAdded &&
        userType !== '' &&
        !isSyncing
      ) {
        checkForNewInterventions()
      }
    }, [tokenValid, isLoggedIn, serverInterventionAdded, userType, isSyncing])
  )



  // Not before the first download is complete: until then there is nothing to compare.
  useGoneProjects(tokenValid && isLoggedIn && serverInterventionAdded && !isSyncing, () => { void fetchJoinedProjects() })

  const syncUserDetails = async () => {
    try {
      const { response } = await getMobileUserDetails()
      if (response && response.data) {
        dispatch(updateUserDetails({ ...response.data, image: response.data.image }))
      }
    } catch (error) {
      console.error("error", error)
    }
  }

  const deleteThis = ["ivn_IkUNHz5Cn2vf7iy0FOcmIBHN", "ivn_fVSURzjYpGU0ozFD60dPrbJF", "ivn_8HnYd9gTXBt108EUALRiEhnp"]


  const refreshUser = async () => {
    const isConnected = await checkInternetConnectivity();
    if (!isConnected) {
      return;
    }
    // refreshSession renews via the SDK's stored refresh token, writes the
    // fresh tokens to Redux, and forces logout itself if the refresh fails.
    // minTtl matches the 5-hour proactive window in
    // hasTimestampExpiredOrCloseToExpiry below.
    await refreshSession({ minTtl: 5 * 60 * 60 })
  }

  function hasTimestampExpiredOrCloseToExpiry(timestamp) {
    // Convert timestamp to milliseconds
    timestamp *= 1000;

    // Get the current time in milliseconds since the Unix epoch
    const currentTime = Date.now();

    // Calculate the time 5 hours (in milliseconds)
    const fiveHoursInMilliseconds = 5 * 60 * 60 * 1000;

    // Check if the provided timestamp is within 5 hours of expiring or has already expired
    return (timestamp - currentTime) <= fiveHoursInMilliseconds;
  }



  const checkInternetConnectivity = async () => {
    const netInfo = await NetInfo.fetch();
    return netInfo.isConnected;
  }


  // Stores a page of downloaded records and answers how many could be read.
  const saveRecords = async (items: any[], logSkipped = true): Promise<number> => {
    let saved = 0
    for (const item of items) {
      const element = convertInventoryToIntervention(item)
      // Conversion returns null/undefined when a server record fails to map
      // (bad geometry, malformed sample tree, etc). Skip it instead of
      // passing it on, otherwise it throws downstream and the record is lost
      // silently. Log it so we can spot bad records.
      if (!element) {
        if (logSkipped) {
          addNewLog({
            logType: 'DATA_SYNC',
            message: `Skipped intervention that failed to convert: ${item?.id || 'unknown id'}`,
            logLevel: 'warn',
            statusCode: '000',
          })
        }
        continue
      }
      await addNewIntervention(element, item.idempotencyKey)
      saved += 1
    }
    return saved
  }

  // Initial backfill: pull EVERY intervention from the server in one pass by
  // walking the pages until we hit a partial or empty page. We only mark the
  // backfill complete (serverInterventionAdded) when the whole scan finishes
  // cleanly; if a page errors mid-way we leave it incomplete so it retries on a
  // later trigger instead of stopping short and stranding interventions.
  const addMobileServerIntervention = async () => {
    if (isBackfilling.current) {
      return
    }
    const isConnected = await checkInternetConnectivity()
    if (!isConnected) {
      return
    }
    isBackfilling.current = true
    try {
      const pageSize = 6
      let page = 1
      let addedCount = 0
      let completed = false
      while (true) {
        const { response, success } = await getMobileInterventions(page.toString())
        if (!success) {
          // Server/network error mid-scan: stop without marking complete so the
          // backfill runs again later and finishes the remaining pages.
          break
        }
        const items = response?.data?.items
        if (!items || items.length === 0) {
          completed = true
          break
        }
        addedCount += await saveRecords(items)
        // A partial page means there are no more pages, so the scan is done.
        if (items.length < pageSize) {
          completed = true
          break
        }
        page += 1
      }
      if (completed) {
        dispatch(updateServerIntervention(true))
        if (addedCount > 0) {
          dispatch(updateNewIntervention())
        }
        addNewLog({
          logType: 'DATA_SYNC',
          message: `Initial backfill complete: ${addedCount} intervention(s) fetched`,
          logLevel: 'info',
          statusCode: '000',
        })
      }
    } catch (err) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: "Error while fetching intervention",
        logLevel: 'error',
        statusCode: '000',
      })
    } finally {
      isBackfilling.current = false
    }
  }

  // Scans the server starting from the newest interventions (page 1) and adds
  // any that the device does not already have. The server returns interventions
  // sorted by creation date (newest first), so newly created interventions
  // always appear at the top. As soon as we hit an intervention we already
  // store, everything below it is older and already synced, so we stop.
  // Answers true when it got that far. A second call joins the running scan.
  const checkForNewInterventions = (): Promise<boolean> => {
    newestScan.current ??= runNewestScan().finally(() => { newestScan.current = null })
    return newestScan.current
  }

  const runNewestScan = async (): Promise<boolean> => {
    let addedCount = 0
    try {
      if (!(await checkInternetConnectivity())) return false
      return await scanNewest(store.getState().appState.unfinishedScan ?? [], {
        getPage: (page) => getMobileInterventions(page.toString()),
        isStored: interventionExists,
        // Without the log line: this runs each time the home screen opens.
        save: async (items) => { addedCount += await saveRecords(items, false) },
        onUnfinished: (ids) => { dispatch(updateUnfinishedScan(ids)) },
      })
    } catch (err) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'Error while checking for new interventions',
        logLevel: 'error',
        statusCode: '000',
      })
      return false
    } finally {
      if (addedCount > 0) {
        // Bump the timestamp so intervention lists/headers re-read from Realm.
        dispatch(updateNewIntervention())
        addNewLog({
          logType: 'DATA_SYNC',
          message: `Fetched ${addedCount} new intervention(s) from server`,
          logLevel: 'info',
          statusCode: '000',
        })
      }
    }
  }

  // The records of projects this person joined, and only those. A download that is
  // cut off goes on from there the next time the home screen or the app is opened.
  const fetchJoinedProjects = async () => {
    if (isFetchingJoined.current) return
    isFetchingJoined.current = true
    let addedCount = 0
    try {
      // First what is new in the other projects. Afterwards that scan would stop at a
      // record from here and never see it.
      if (!(await checkForNewInterventions())) return
      const userId = store.getState().userState.id
      for (const project of store.getState().appState.projectsToFetch ?? []) {
        const result = await downloadProject(project, {
          getPage: (page, projectId) => getMobileInterventions(page.toString(), projectId),
          isStored: interventionExists,
          save: async (items) => { addedCount += await saveRecords(items) },
          // Not after a logout, and not once the person has left the project.
          isWanted: () => {
            const { appState, userState } = store.getState()
            return appState.isLoggedIn && userState.id === userId
              && !!appState.projectsToFetch?.some(({ id }) => id === project.id)
          },
          onPage: (next) => { dispatch(updateProjectProgress({ id: project.id, next })) },
        })
        if (result === 'done') dispatch(updateProjectProgress({ id: project.id, next: null }))
        if (result === 'unsupported') {
          // Then there is only the download of everything.
          dispatch(updateProjectsToFetch([]))
          dispatch(updateServerIntervention(false))
          return
        }
      }
    } catch (err) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'Error while fetching the records of a joined project',
        logLevel: 'error',
        statusCode: '000',
      })
    } finally {
      isFetchingJoined.current = false
      if (addedCount > 0) dispatch(updateNewIntervention())
    }
  }

  return (
    <View style={styles.container}>
      <Pressable style={[styles.iconWrapper, styles.hamburger]} onPress={openHomeDrawer}>
        <HamburgerIcon onPress={openHomeDrawer} width={SCALE_24} height={SCALE_24} />
        <UnreadBadge />
      </Pressable>
      <View style={{ alignItems: 'flex-start', gap: 5 }}>
        <SpeciesSync />
        <SyncIntervention isLoggedIn={isLoggedIn} tokenValid={tokenValid} />
        <SyncMonitoringPlot isLoggedIn={isLoggedIn} tokenValid={tokenValid} />
      </View>
      <ProjectInviteModal />
      <DomainJoinModal />
      <View style={styles.sectionWrapper} />
      {userType && <GuideTarget id={GUIDE_TARGETS.PROJECT_PICKER}>
        <Pressable style={[styles.iconWrapper, styles.commonIcon]} onPress={toggleProjectModal}>
          <HomeMapIcon
            onPress={toggleProjectModal}
            width={SCALE_24} height={SCALE_24}
          />
        </Pressable>
      </GuideTarget>}
      {!isSimple && <Pressable style={[styles.iconWrapper, styles.commonIcon]} onPress={toggleFilterModal}>
        <FilterMapIcon
          onPress={toggleFilterModal}
          width={SCALE_24} height={SCALE_24}
        />
      </Pressable>}
    </View>
  )
}

export default HomeHeader

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    height: 50,
    width: '100%',
    zIndex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    top: 80,
  },
  iconWrapper: {
    width: 50,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.NEW_PRIMARY,
  },
  sectionWrapper: {
    flex: 1,
  },
  hamburger: {
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    marginRight: 10
  },
  commonIcon: {
    borderRadius: 10,
    marginRight: 15
  }
})
