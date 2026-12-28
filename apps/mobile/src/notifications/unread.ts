import { useEffect, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import NetInfo from '@react-native-community/netinfo'
import { getMessaging, onMessage } from '@react-native-firebase/messaging'
import { getUnreadNotificationCount } from 'src/api/api.fetch'

// How many messages wait in the notification list. This is what makes sure
// nobody misses one: a push can fail to arrive (switched off, or replaced by a
// newer one while the phone was offline), the list on the server cannot.

let count = 0
// Rises on logout, so an answer still on its way is not shown to the next user.
let session = 0
let latest = 0
const listeners = new Set<() => void>()

const setCount = (next: number) => {
  if (next === count) return
  count = next
  listeners.forEach(listener => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useUnreadCount = (): number => useSyncExternalStore(subscribe, () => count)

/** Keeps the last known number when there is no answer, say without signal. */
export const refreshUnread = async (): Promise<void> => {
  const startedIn = session
  const request = ++latest
  const { response, success } = await getUnreadNotificationCount()
  const next = response?.data?.unreadCount
  if (success && typeof next === 'number' && session === startedIn && request === latest) setCount(next)
}

/** Mounted once, on the home map, which stays mounted under every other screen. */
export const useUnreadRefresh = (isLoggedIn: boolean) => {
  useEffect(() => {
    if (!isLoggedIn) return
    void refreshUnread()
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') void refreshUnread()
    })
    let wasOnline = true
    const stopNetwork = NetInfo.addEventListener(({ isConnected }) => {
      if (isConnected && !wasOnline) void refreshUnread()
      wasOnline = isConnected !== false
    })
    const stopMessages = onMessage(getMessaging(), async () => {
      void refreshUnread()
    })
    return () => {
      appState.remove()
      stopNetwork()
      stopMessages()
      session += 1
      setCount(0)
    }
  }, [isLoggedIn])
}
