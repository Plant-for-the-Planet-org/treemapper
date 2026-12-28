import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import notifee, { AndroidImportance, AuthorizationStatus } from '@notifee/react-native'
import {
  deleteToken,
  getMessaging,
  getToken,
  onMessage,
  onTokenRefresh,
  setBackgroundMessageHandler,
} from '@react-native-firebase/messaging'
import Bugsnag from '@bugsnag/expo'
import { reportNotifeePress } from 'src/remeasurement/pushTap'

// Push runs on Firebase Cloud Messaging. The server sends to the FCM token the
// app reports through device registration (`fcmToken` on user_device).
//
// Who draws the notification depends on the app's state:
// - Background or killed: the OS draws it from the FCM `notification` payload.
// - Foreground on iOS: also the OS, told to by
//   `messaging_ios_foreground_presentation_options` in firebase.json.
// - Foreground on Android: nobody, unless we do. FCM hands the message to
//   onMessage and draws nothing, so Notifee displays it below.

// Must match `messaging_android_notification_channel_id` in firebase.json, so a
// background message and a foreground one land in the same channel.
export const DEFAULT_CHANNEL_ID = 'default'

// Set once we have shown the OS notification prompt, so we never ask again.
const NOTIFICATION_ASKED_KEY = 'notification-permission-asked'

const isGranted = (status: AuthorizationStatus): boolean =>
  status === AuthorizationStatus.AUTHORIZED || status === AuthorizationStatus.PROVISIONAL

export const hasPushPermission = async (): Promise<boolean> => {
  try {
    const settings = await notifee.getNotificationSettings()
    return isGranted(settings.authorizationStatus)
  } catch {
    return false
  }
}

// Ask at most once. If permission is already granted, or we have asked before,
// do nothing, so a previous denial is never re-prompted. Notifee covers the
// Android 13+ POST_NOTIFICATIONS runtime prompt as well as the iOS one.
const requestPermissionOnce = async (): Promise<void> => {
  if (await hasPushPermission()) {
    return
  }
  const alreadyAsked = await AsyncStorage.getItem(NOTIFICATION_ASKED_KEY)
  if (alreadyAsked) {
    return
  }
  await notifee.requestPermission()
  await AsyncStorage.setItem(NOTIFICATION_ASKED_KEY, 'true')
}

// The FCM registration token for this install, or null when there is none yet.
// getToken throws on an Android phone without Google Play services, and on iOS
// before APNs has handed over its token, so a failure here is expected and
// quiet: registration simply sends no token and tries again next app open.
export const getPushToken = async (): Promise<string | null> => {
  try {
    const token = await getToken(getMessaging())
    return token || null
  } catch {
    return null
  }
}

const RELEASE_TIMEOUT_MS = 5000

/**
 * On logout. Gives the token back to Firebase, so nothing meant for the person
 * who left can reach this phone, whatever the server still has stored. The
 * next sign-in gets a new one. Never throws and never holds up the logout.
 */
export const releasePushToken = async (): Promise<void> => {
  try {
    await Promise.race([
      deleteToken(getMessaging()),
      new Promise(resolve => setTimeout(resolve, RELEASE_TIMEOUT_MS)),
    ])
  } catch {
    // No signal or no Play services.
  }
}

// FCM rotates tokens on its own schedule. Returns the unsubscribe function.
export const subscribeToPushTokenRefresh = (listener: (token: string) => void): (() => void) =>
  onTokenRefresh(getMessaging(), listener)

let foregroundUnsubscribe: (() => void) | null = null

// Called once from the startup tasks.
export const initializePushNotifications = async (): Promise<void> => {
  try {
    if (Platform.OS === 'android') {
      // HIGH so a foreground message shows as a heads-up banner, like a
      // background one does.
      await notifee.createChannel({
        id: DEFAULT_CHANNEL_ID,
        name: 'General',
        importance: AndroidImportance.HIGH,
      })
    }

    await requestPermissionOnce()

    if (Platform.OS === 'android' && !foregroundUnsubscribe) {
      foregroundUnsubscribe = onMessage(getMessaging(), async (message) => {
        const { notification } = message
        if (!notification) {
          // Data-only message: nothing to show.
          return
        }
        const uid = message.data?.notificationUid
        await notifee.displayNotification({
          // The same reminder sent twice replaces itself.
          ...(typeof uid === 'string' && uid ? { id: uid } : {}),
          title: notification.title,
          body: notification.body,
          data: message.data,
          android: {
            channelId: DEFAULT_CHANNEL_ID,
            pressAction: { id: 'default' },
          },
        })
      })
    }
  } catch (error) {
    Bugsnag.notify(error as Error)
    throw error
  }
}

// Must run before the root component registers (see index.js). Without a
// handler, a data message that arrives while the app is closed logs a warning
// and Android may not wake the app for it. The OS already displays
// `notification` messages in the background, so there is nothing to do here.
// Notifee needs the same: a press or dismiss on a notification it drew fires a
// background event, and Notifee warns on every one when no handler is set.
export const registerBackgroundPushHandler = (): void => {
  setBackgroundMessageHandler(getMessaging(), async () => {})
  notifee.onBackgroundEvent(async event => reportNotifeePress(event))
}
