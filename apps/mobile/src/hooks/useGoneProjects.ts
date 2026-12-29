import { useCallback, useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import NetInfo from '@react-native-community/netinfo'
import Bugsnag from '@bugsnag/expo'
import { Directory, File } from 'expo-file-system'
import store from 'src/store'
import { getMyProjectIds } from 'src/api/api.fetch'
import { appRealm } from 'src/db/RealmProvider'
import { GoneProjectsResult, removeGoneProjects } from 'src/db/goneProjects'
import useLogManagement from 'src/hooks/realm/useLogManagement'
import {
  updateKnownProjectIds,
  updateNewIntervention,
  updateProjectsToFetch,
  updateRefetchProject,
} from 'src/store/slice/appStateSlice'
import { RealmSchema } from 'src/types/enum/db.enum'
import { ProjectInterface } from 'src/types/interface/app.interface'
import { basePath } from 'src/utils/helpers/fileManagementHelper'
import { updateFilePath } from 'src/utils/helpers/fileSystemHelper'

// Best effort: a file that is already gone is not an error.
const deleteFiles = ({ photos, recordIds }: GoneProjectsResult) => {
  const targets = [
    ...photos.map((uri) => () => new File(updateFilePath(uri))),
    ...recordIds.map((id) => () => new Directory(`${basePath}/${id}`)),
  ]
  for (const target of targets) {
    try {
      const item = target()
      if (item.exists) item.delete()
    } catch {
      // Ignore: nothing left to clean.
    }
  }
}

/**
 * Asks the server which projects this person belongs to, each time the home screen
 * or the app is opened, and brings the phone in line:
 *
 * - what was sent from a project that is gone is removed (see removeGoneProjects),
 * - a project that is new here gets its older records, through `fetchJoined`. The
 *   usual check for new records stops at the first one it knows, so it never
 *   reaches those.
 */
const useGoneProjects = (ready: boolean, fetchJoined: () => void) => {
  const navigation = useNavigation()
  const { addNewLog } = useLogManagement()
  const running = useRef(false)

  const check = async () => {
    if (!ready || running.current) return
    running.current = true
    try {
      const userId = store.getState().userState.id
      if (!userId || !(await NetInfo.fetch()).isConnected) return
      const { response, success } = await getMyProjectIds()
      const ids: unknown = response?.data
      // An older server does not know the route. Then nothing is touched.
      if (!success || !Array.isArray(ids)) return

      const { appState, userState, syncState, displayMapState } = store.getState()
      if (!appState.isLoggedIn || userState.id !== userId) return
      // Not while a record can be on the screen or on its way to the server. The
      // next time the home screen opens is soon enough.
      if (!navigation.isFocused() || displayMapState.showCarousel || syncState.isSyncing) return

      const result = removeGoneProjects(appRealm, ids, userId)
      deleteFiles(result)
      if (result.removed > 0) {
        store.dispatch(updateNewIntervention())
        addNewLog({
          logType: 'DATA_SYNC',
          message: `Removed ${result.removed} uploaded item(s) of projects this account no longer has`,
          logLevel: 'info',
          statusCode: '000',
        })
      }

      const known = appState.knownProjectIds
      const joined: string[] = known ? ids.filter((id) => !known.includes(id)) : []
      const isNew = joined.length > 0
      const isListed = [...appRealm.objects<ProjectInterface>(RealmSchema.Projects)]
        .every((project) => ids.includes(project.id))
      const waiting = appState.projectsToFetch ?? []
      const toFetch = [
        ...waiting.filter(({ id }) => ids.includes(id) && !joined.includes(id)),
        ...joined.map((id) => ({ id, page: 1 })),
      ]
      if (isNew || toFetch.length !== waiting.length) store.dispatch(updateProjectsToFetch(toFetch))
      if (isNew || !isListed) store.dispatch(updateRefetchProject())
      if (!known || isNew || known.length !== ids.length) store.dispatch(updateKnownProjectIds(ids))
      if (toFetch.length > 0) fetchJoined()
    } catch (error) {
      Bugsnag.notify(error as Error)
    } finally {
      running.current = false
    }
  }
  const latest = useRef(check)
  latest.current = check

  useFocusEffect(useCallback(() => { void latest.current() }, [ready]))

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void latest.current()
    })
    return () => subscription.remove()
  }, [])
}

export default useGoneProjects
