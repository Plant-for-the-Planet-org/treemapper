import { useCallback } from 'react'
import * as Linking from 'expo-linking'
import { useNavigation } from '@react-navigation/native'
import type { StackNavigationProp } from '@react-navigation/stack'
import { useRealm } from '@realm/react'
import { useDispatch, useStore } from 'react-redux'
import { RootState } from 'src/store'
import { updateProjectModal } from 'src/store/slice/displayMapSlice'
import { updateCurrentProject, updateProjectSite } from 'src/store/slice/projectStateSlice'
import { RealmSchema } from 'src/types/enum/db.enum'
import { ProjectInterface } from 'src/types/interface/app.interface'
import { RootStackParamList } from 'src/types/type/navigation.type'

/**
 * Reads `treemapper://add-tree?project=<uid>`, the link behind "Add your first
 * tree" on the web Overview (apps/web/src/lib/openInApp.ts). Null for any other
 * link.
 */
export const parseAddTreeLink = (url: string): { projectId: string } | null => {
  try {
    const { scheme, hostname, queryParams } = Linking.parse(url)
    if (scheme !== 'treemapper' || hostname !== 'add-tree') return null
    const project = queryParams?.project
    return { projectId: typeof project === 'string' ? project : '' }
  } catch {
    return null
  }
}

/** Opens the single tree flow, the same one as "Single Tree" in the + menu. */
const useAddTreeLink = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const dispatch = useDispatch()
  const store = useStore<RootState>()
  const realm = useRealm()

  return useCallback((projectId: string) => {
    const { projectState, userState } = store.getState()
    const currentId = projectState.currentProject.projectId

    // The tree belongs in the project the user was looking at on the web. One
    // this phone does not have is ignored and the current project stays.
    const project = projectId && projectId !== currentId
      ? realm.objectForPrimaryKey<ProjectInterface>(RealmSchema.Projects, projectId)
      : null
    if (project) {
      dispatch(updateCurrentProject({ name: project.name, id: project.id }))
      dispatch(updateProjectSite({ name: '', id: '' }))
    } else if (!currentId && userState.type) {
      // Same rule as the + menu: a signed-in user picks a project first.
      navigation.navigate('Home')
      dispatch(updateProjectModal(true))
      return
    }

    navigation.navigate('InterventionForm', { id: 'single-tree-registration' })
  }, [navigation, dispatch, store, realm])
}

export default useAddTreeLink
