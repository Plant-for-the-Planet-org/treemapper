import { Alert } from 'react-native'
import i18next from 'src/locales'
import { OfflineArea } from './offlineAreaStore'

/**
 * Asks before an area goes. A download still running is "stopped", not
 * "deleted", in the words used, since that is how it feels from the list.
 */
export const confirmDeleteArea = (area: OfflineArea, onConfirm: () => void) => {
  const inProgress = area.state === 'downloading' || area.state === 'waiting' || area.state === 'stopped'
  Alert.alert(
    i18next.t(inProgress ? 'label.offline_cancel_title' : 'label.offline_delete_title'),
    i18next.t(inProgress ? 'label.offline_cancel_message' : 'label.offline_delete_message', {
      name: area.meta.name,
    }),
    [
      { text: i18next.t('label.offline_keep'), style: 'cancel' },
      {
        text: i18next.t(inProgress ? 'label.offline_cancel_confirm' : 'label.offline_delete'),
        style: 'destructive',
        onPress: onConfirm,
      },
    ],
  )
}
