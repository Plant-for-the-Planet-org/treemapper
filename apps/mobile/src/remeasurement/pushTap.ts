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

/** Any other push: a message from a project, say. The text is what the phone showed. */
export interface MessageTap {
  notificationUid?: string
  title?: string
  message?: string
}

type Data = Record<string, unknown> | undefined
type Shown = { title?: unknown; body?: unknown } | undefined

/** One listener. A tap from before it was ready is handed over when it is. */
const tapChannel = <T>() => {
  let waiting: T | null = null
  let listener: ((tap: T) => void) | null = null
  return {
    send: (tap: T) => {
      if (listener) listener(tap)
      else waiting = tap
    },
    listen: (next: (tap: T) => void): (() => void) => {
      listener = next
      if (waiting) {
        const tap = waiting
        waiting = null
        next(tap)
      }
      return () => {
        if (listener === next) listener = null
      }
    },
  }
}

const reminders = tapChannel<ReminderTap>()
const messages = tapChannel<MessageTap>()
let lastSeen = ''

/** The same tap can arrive twice: Firebase and Notifee both report some. */
const isRepeat = (notificationUid?: string): boolean => {
  if (!notificationUid) return false
  if (notificationUid === lastSeen) return true
  lastSeen = notificationUid
  return false
}

export const openReminder = (tap: ReminderTap) => {
  if (!isRepeat(tap.notificationUid)) reminders.send(tap)
}

const asText = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

const report = (data: Data, shown: Shown) => {
  if (!data?.category) return
  if (data.category !== 'remeasurement' || !data.projectUid) {
    const notificationUid = asText(data.notificationUid)
    if (isRepeat(notificationUid)) return
    messages.send({ notificationUid, title: asText(shown?.title), message: asText(shown?.body) })
    return
  }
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

/** Both are heard by the home screen only. */
export const onReminderTap = reminders.listen
export const onMessageTap = messages.listen

/** Also the background handler, see registerBackgroundPushHandler. */
export const reportNotifeePress = ({ type, detail }: Event) => {
  if (type === EventType.PRESS) report(detail.notification?.data, detail.notification)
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
  onNotificationOpenedApp(getMessaging(), message => report(message?.data, message?.notification))
  notifee.onForegroundEvent(reportNotifeePress)
  const fromFirebase = await getInitialNotification(getMessaging())
  report(fromFirebase?.data, fromFirebase?.notification)
  const fromNotifee = (await notifee.getInitialNotification())?.notification
  report(fromNotifee?.data, fromNotifee)
}
