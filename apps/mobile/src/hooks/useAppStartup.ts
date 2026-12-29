import { useEffect, useRef, useCallback } from 'react'
import { AppState } from 'react-native'
import { pruneActivityLogs } from 'src/db/activityLogCleanup'
import { appRealm } from 'src/db/RealmProvider'
import { resumePatrolTrackingOnForeground } from 'src/patrol/patrolTracking'
import { repairHalfUploadedTrees, requeueForgottenVisits } from 'src/utils/helpers/interventionHelper/storedRecord'
import { initializePushNotifications } from 'src/utils/pushNotifications'

interface StartupTask {
  name: string
  execute: () => Promise<void>
}

interface UseAppStartupResult {
  isInitialized: boolean
  error: Error | null
}

const useAppStartup = (): UseAppStartupResult => {
  const isInitializedRef = useRef(false)
  const errorRef = useRef<Error | null>(null)

  const runStartupTasks = useCallback(async (): Promise<void> => {
    if (isInitializedRef.current) {
      return
    }

    const tasks: StartupTask[] = [
      {
        // First, because the next task can wait for an answer from the user.
        name: 'ForgottenVisits',
        execute: async () => {
          repairHalfUploadedTrees(appRealm)
          requeueForgottenVisits(appRealm)
        },
      },
      {
        // Permission prompt (once), Android channel, foreground display.
        // The FCM token itself is read by useDeviceRegistration.
        name: 'PushNotifications',
        execute: initializePushNotifications,
      },
      {
        // Drops activity logs past the retention window. Synchronous Realm
        // work, wrapped to fit the task signature.
        name: 'ActivityLogCleanup',
        execute: async () => {
          pruneActivityLogs()
        },
      },
      {
        // A patrol left open by a reboot or an app update.
        name: 'PatrolTracking',
        execute: resumePatrolTrackingOnForeground,
      },
      // Add more startup tasks here as needed
      // Example:
      // {
      //   name: 'Analytics',
      //   execute: initializeAnalytics,
      // },
    ]

    for (const task of tasks) {
      try {
        await task.execute()
      } catch (error) {
        errorRef.current = error as Error
        // Continue with other tasks even if one fails
        // The app should not crash due to startup task failures
      }
    }

    isInitializedRef.current = true
  }, [])

  useEffect(() => {
    runStartupTasks()
  }, [runStartupTasks])

  // Also prune when the app comes back to the foreground, not only on a cold
  // start. A field phone can stay backgrounded for days at a time and still be
  // "opened" every morning, so a cold-start-only sweep would let logs pile up
  // on exactly the devices that write the most of them.
  //
  // Safe to run this often: pruneActivityLogs returns before opening a write
  // transaction when nothing has aged out, which is the usual case.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        pruneActivityLogs()
        void resumePatrolTrackingOnForeground()
      }
    })

    return () => subscription.remove()
  }, [])

  return {
    isInitialized: isInitializedRef.current,
    error: errorRef.current,
  }
}

export default useAppStartup
