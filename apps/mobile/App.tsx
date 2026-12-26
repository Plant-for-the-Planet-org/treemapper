import 'src/utils/initializeServices'
// Defines the background location task. Must load before the app renders.
import 'src/patrol/patrolTracking'
import React, { useEffect } from 'react'
import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native'
import { PostHogProvider } from 'posthog-react-native'
import { applyStoredLanguage } from 'src/locales'
import RootNavigator from './src/navigation/RootNavigator'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Provider } from 'react-redux'
import store, { persister } from 'src/store'
import { PersistGate } from 'redux-persist/integration/react'
import { Auth0Provider } from 'react-native-auth0'
import { RealmProvider } from 'src/db/RealmProvider'
import 'src/utils/constants/mapboxLogger'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import 'react-native-get-random-values'
import { ToastProvider } from 'react-native-toast-notifications'
import { StatusBar } from 'expo-status-bar'
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet'
import { useKeepAwake } from 'expo-keep-awake'
import GuideCard from 'src/components/guide/GuideCard'
import { setGuideRoute } from 'src/guide/guideStore'
import AnalyticsConsentGate from 'src/components/analytics/AnalyticsConsentGate'
import AppRatingGate from 'src/components/rating/AppRatingGate'
import { PatrolGarminProvider } from 'src/patrol/PatrolGarmin'


// PostHog is controlled entirely by env. There is no build-type fallback, so
// nothing is inferred from debug vs release:
//   EXPO_PUBLIC_POSTHOG_ENABLED=true  sends events to the dashboard
//   EXPO_PUBLIC_POSTHOG_DEBUG=true    logs every capture to the console
//
// Both fail closed: anything other than 'true', including unset, means off.
// Over-collecting by accident is worse than under-collecting, and an empty
// dashboard gets noticed while silent extra collection does not.
//
// The cost of that choice: a release build with ENABLED unset ships with
// analytics off and looks healthy. Setting it is part of the release checklist.
//
// EXPO_PUBLIC_* values are inlined at build time, so a change needs a restart
// with the cache cleared (`npx expo start -c`), not just a reload. Read each
// name directly: Expo cannot inline a computed or destructured key.
const analyticsDisabled = process.env.EXPO_PUBLIC_POSTHOG_ENABLED !== 'true'
const analyticsDebug = process.env.EXPO_PUBLIC_POSTHOG_DEBUG === 'true'


export default function App() {
  // Keeps the screen on for as long as the app is in the foreground, so a
  // long field session (mapping, recording trees) is never cut short by
  // auto-lock. The OS drops the lock on its own when the app backgrounds.
  useKeepAwake()
  // The walkthrough card picks its step from the focused screen, so it is told
  // about every navigation change.
  const navigationRef = useNavigationContainerRef()
  // The deepest focused route: a tab such as `Map` rather than its `Home` parent.
  const reportRoute = () => {
    const route = navigationRef.getCurrentRoute() as { name?: string } | undefined
    setGuideRoute(route?.name ?? null)
  }
  // useEffect(() => {
  //   applyStoredLanguage()
  // }, [])

  return (
    <SafeAreaProvider>
      <StatusBar translucent />
      <Auth0Provider
        domain={process.env.EXPO_PUBLIC_AUTH0_DOMAIN}
        clientId={process.env.EXPO_PUBLIC_CLIENT_ID_AUTH0}>
        <RealmProvider>
          <Provider store={store}>
            <ToastProvider>
              <PersistGate loading={null} persistor={persister}>
                <GestureHandlerRootView style={{ flex: 1 }}>
                  <BottomSheetModalProvider>
                    <NavigationContainer
                      ref={navigationRef}
                      onReady={reportRoute}
                      onStateChange={reportRoute}>
                      <PostHogProvider
                        apiKey={process.env.EXPO_PUBLIC_POSTHOG_API_KEY}
                        debug={analyticsDebug}
                        options={{
                          host: process.env.EXPO_PUBLIC_POSTHOG_HOST,
                          disabled: analyticsDisabled,
                          // No location from the IP address. The SDK's default
                          // lets PostHog add city, postal code and coordinates
                          // to every event, which the consent text promises we
                          // never collect. The web dashboard does the same.
                          disableGeoip: true,
                        }}
                        autocapture={{
                          captureScreens: false,
                          captureTouches: true,
                          // Only names we write ourselves. By default the
                          // library also sends 'children', the text under the
                          // finger, which can be an email, a name or a note.
                          // Accessibility labels stay out too: they are
                          // translated and can hold live values.
                          propsToCapture: ['testID', 'ph-label'],
                        }}>
                        {/* Above the screens, so a patrol keeps its Garmin
                            when the user leaves the patrol screen. */}
                        <PatrolGarminProvider>
                          <RootNavigator />
                        </PatrolGarminProvider>
                        {/* Needs PostHog and the rehydrated store, so it sits here. */}
                        <AnalyticsConsentGate />
                        <AppRatingGate />
                      </PostHogProvider>
                    </NavigationContainer>
                  </BottomSheetModalProvider>
                  {/* After the bottom sheets, so the card stays visible above
                      the project picker it may be asking the user to use. */}
                  <GuideCard />
                </GestureHandlerRootView>
              </PersistGate>
            </ToastProvider>
          </Provider>
        </RealmProvider>
      </Auth0Provider>
    </SafeAreaProvider>
  )
}