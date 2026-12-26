import notifee, { Event, EventType } from '@notifee/react-native'
import {
  getInitialNotification,
  getMessaging,
  onNotificationOpenedApp,
} from '@react-native-firebase/messaging'

/** What the server puts in `data` of a reminder (remeasurement-reminders.service.ts). */
export interface ReminderTap {
  projectUid: string
  target: 'map' | 'plots'
  notificationUid?: string
}

type Data = Record<string, unknown> | undefined

let waiting: ReminderTap | null = null
let listener: ((tap: ReminderTap) => void) | null = null
let lastSeen = ''

export const openReminder = (tap: ReminderTap) => {
  // The same tap can arrive twice: Firebase and Notifee both report some.
  if (tap.notificationUid) {
    if (tap.notificationUid === lastSeen) return
    lastSeen = tap.notificationUid
  }
  if (listener) listener(tap)
  else waiting = tap
}

const report = (data: Data) => {
  if (data?.category !== 'remeasurement' || !data.projectUid) return
  openReminder({
    projectUid: String(data.projectUid),
    target: data.target === 'plots' ? 'plots' : 'map',
    notificationUid: data.notificationUid ? String(data.notificationUid) : undefined,
  })
}

/** Reads the link stored with a reminder in the notification list. */
export const reminderFromLink = (link?: string): ReminderTap | null => {
  const [category, projectUid, target] = (link ?? '').split('/')
  if (category !== 'remeasurement' || !projectUid) return null
  return { projectUid, target: target === 'plots' ? 'plots' : 'map' }
}

/** One listener, the home screen. A tap from before it was ready is handed over now. */
export const onReminderTap = (next: (tap: ReminderTap) => void): (() => void) => {
  listener = next
  if (waiting) {
    const tap = waiting
    waiting = null
    next(tap)
  }
  return () => {
    if (listener === next) listener = null
  }
}

/** Also the background handler, see registerBackgroundPushHandler. */
export const reportNotifeePress = ({ type, detail }: Event) => {
  if (type === EventType.PRESS) report(detail.notification?.data)
}

let watching = false

/**
 * Called once. Who reports a tap depends on who drew the notification: Firebase
 * for one the OS drew, Notifee for one the app drew (Android, app open). Each
 * has its own call for the tap that started the app.
 */
export const watchPushTaps = async (): Promise<void> => {
  if (watching) return
  watching = true
  onNotificationOpenedApp(getMessaging(), message => report(message?.data))
  notifee.onForegroundEvent(reportNotifeePress)
  report((await getInitialNotification(getMessaging()))?.data)
  report((await notifee.getInitialNotification())?.notification.data)
}
