import React, { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { useSelector } from 'react-redux'
import i18next from 'i18next'

import Header from 'src/components/common/Header'
import { refreshSession } from 'src/api/sessionManager'
import store, { RootState } from 'src/store'
import { Colors, Typography } from 'src/utils/constants'
import { WEB_DASHBOARD_URL, webOverviewUrl } from 'src/utils/constants/webDashboard'
import openWebView from 'src/utils/helpers/appHelper/openWebView'

/**
 * Overview (TMP-88): the web dashboard's project overview, shown inside the app
 * the same way GuideView shows the docs. The page itself is laid out for phones
 * on the web side (TMP-95), so there is one overview to maintain.
 *
 * The web app keeps its sign-in in localStorage, not in a cookie, so the app's
 * own access token is put there before the page's scripts run.
 */

// Compare whole origins: a prefix test would let localhost:30001 or
// treemapper.app.example.com through.
const originOf = (url: string) => url.match(/^https?:\/\/[^/?#]+/i)?.[0].toLowerCase()

const OverviewView = () => {
  const projectId = useSelector(
    (state: RootState) => state.projectState.currentProject?.projectId,
  )
  // null while the token is being checked, so the page never loads without it.
  const [token, setToken] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  // Part of the web view's key: trying again starts a fresh one.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    // Renews only when the token is about to expire. A refresh that cannot
    // reach Auth0 returns null; the stored token may still be good.
    refreshSession({ minTtl: 5 * 60 }).then(fresh => {
      if (active) setToken(fresh || store.getState().appState.accessToken || '')
    })
    return () => { active = false }
  }, [])

  const signInScript = useMemo(
    () => `
      (function() {
        // Only ever hand the token to our own dashboard.
        if (window.location.origin !== ${JSON.stringify(WEB_DASHBOARD_URL)}) return;
        var token = ${JSON.stringify(token || '')};
        if (token) window.localStorage.setItem('access_token', token);
        // Already in the app, so no "Better on the app" banner and no redirect
        // into it (MobileAppRedirect on the web side).
        window.sessionStorage.setItem('treemapper-banner-dismissed', 'true');
      })();
      true;
    `,
    [token],
  )

  const retry = () => {
    setFailed(false)
    setAttempt(n => n + 1)
  }

  const loader = (
    <View style={styles.overlay}>
      <ActivityIndicator size="large" color={Colors.NEW_PRIMARY} />
    </View>
  )

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <Header label={i18next.t('label.overview')} />
      <View style={styles.page}>
        {token === null ? loader : (
          <WebView
            key={attempt}
            source={{ uri: webOverviewUrl(projectId) }}
            injectedJavaScriptBeforeContentLoaded={signInScript}
            domStorageEnabled
            javaScriptEnabled
            startInLoadingState
            renderLoading={() => loader}
            onError={() => setFailed(true)}
            onShouldStartLoadWithRequest={request => {
              // Links out of the dashboard open in the in-app browser. Frames
              // inside the page (iOS reports those too) are left alone.
              if (request.isTopFrame === false) return true
              if (!/^https?:/i.test(request.url)) return true
              if (originOf(request.url) === WEB_DASHBOARD_URL) return true
              openWebView(request.url)
              return false
            }}
            style={styles.page}
          />
        )}
        {failed && (
          <View style={styles.overlay}>
            <Text style={styles.errorText}>{i18next.t('label.overview_load_error')}</Text>
            <TouchableOpacity style={styles.retry} onPress={retry} accessibilityRole="button">
              <Text style={styles.retryText}>{i18next.t('label.overview_retry')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </SafeAreaView>
  )
}

export default OverviewView

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.WHITE,
  },
  page: {
    flex: 1,
    backgroundColor: Colors.WHITE,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    padding: 24,
    gap: 16,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.WHITE,
  },
  errorText: {
    fontSize: Typography.FONT_SIZE_16,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.DARK_TEXT,
    textAlign: 'center',
    lineHeight: 24,
  },
  retry: {
    backgroundColor: Colors.NEW_PRIMARY,
    borderRadius: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  retryText: {
    fontSize: Typography.FONT_SIZE_16,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    color: Colors.WHITE,
  },
})
