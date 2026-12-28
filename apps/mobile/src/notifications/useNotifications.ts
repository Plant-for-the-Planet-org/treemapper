import { useEffect } from 'react'
import { useSelector } from 'react-redux'
import { useNavigation } from '@react-navigation/native'
import { RootState } from 'src/store'
import { onMessageTap } from 'src/remeasurement/pushTap'
import { useUnreadRefresh } from './unread'

/**
 * Keeps the unread count up to date and opens a message the user tapped.
 * Reminders open the map instead, see useRemeasurement. Mounted once, on the
 * home map, which stays mounted under every other screen.
 */
const useNotifications = () => {
  const navigation = useNavigation<any>()
  const isLoggedIn = useSelector((state: RootState) => state.appState.isLoggedIn)
  useUnreadRefresh(isLoggedIn)

  useEffect(() => {
    if (!isLoggedIn) return
    return onMessageTap(({ notificationUid, title, message }) => {
      // A server from before this sends no id. Then the list has to do.
      if (notificationUid) navigation.navigate('NotificationDetail', { notificationUid, known: { title, message } })
      else navigation.navigate('Notification')
    })
  }, [isLoggedIn, navigation])
}

export default useNotifications
