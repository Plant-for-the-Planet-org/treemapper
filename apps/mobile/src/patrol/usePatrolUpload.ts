import { useSyncExternalStore } from 'react'
import { useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { useSelector } from 'react-redux'
import { useToast } from 'react-native-toast-notifications'
import i18next from 'src/locales'
import { RootState } from 'src/store'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { getPatrolUploads, subscribeToPatrolUploads, syncPatrol, syncPendingPatrols } from './patrolSync'

/** Uploading patrols, with the messages, for every screen that offers it. */
const usePatrolUpload = () => {
  const toast = useToast()
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const userId = useSelector((s: RootState) => s.userState.id) || ''
  const isLoggedIn = useSelector((s: RootState) => s.appState.isLoggedIn)
  const uploads = useSyncExternalStore(subscribeToPatrolUploads, getPatrolUploads)

  const signedIn = () => {
    if (isLoggedIn) return true
    navigation.navigate('HomeSideDrawer')
    toast.show(i18next.t('label.patrol_sign_in'))
    return false
  }

  const uploadAll = async () => {
    if (!signedIn()) return
    const r = await syncPendingPatrols(userId)
    if (r.failed) {
      toast.show(i18next.t('label.patrol_sync_some_failed', { failed: r.failed, total: r.total }), { type: 'danger' })
    } else if (r.total) {
      toast.show(i18next.t('label.patrol_sync_done'), { type: 'success' })
    }
  }

  const uploadOne = async (patrolId: string) => {
    if (!signedIn()) return
    const r = await syncPatrol(patrolId)
    if (r.ok) toast.show(i18next.t('label.patrol_sync_done'), { type: 'success' })
    // The reason itself is shown on the patrol.
    else toast.show(i18next.t('label.patrol_sync_failed'), { type: 'danger' })
  }

  return { batch: uploads.batch, uploadingIds: uploads.ids, uploadAll, uploadOne }
}

export default usePatrolUpload
