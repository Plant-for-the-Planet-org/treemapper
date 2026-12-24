import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, BackHandler, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { useSelector } from 'react-redux'
import i18next from 'i18next'
import { Ionicons } from '@expo/vector-icons'
import * as Clipboard from 'expo-clipboard'

import Header from 'src/components/common/Header'
import { refreshSession } from 'src/api/sessionManager'
import store, { RootState } from 'src/store'
import { Colors, Typography } from 'src/utils/constants'
import {
  WEB_DASHBOARD_URL,
  pathFromWebUrl,
  shareableWebUrl,
  webOverviewUrl,
} from 'src/utils/constants/webDashboard'
import useAddTreeLink, { parseAddTreeLink } from 'src/hooks/useAddTreeLink'
import openWebView from 'src/utils/helpers/appHelper/openWebView'

/**
 * Overview (TMP-88): the web dashboard's project overview, shown inside the app
 * the same way GuideView shows the docs. The page itself is laid out for phones
 * on the web side (TMP-95), so there is one overview to maintain.
 *
 * The web app keeps its sign-in in localStorage, not in a cookie, so the app's
 * own access token is put there before the page's scripts run. The same script
 * says the page is inside the app. The project selected in the app goes in the
 * address, which the web side treats as the source of truth.
 */

// Compare whole origins: a prefix test would let localhost:30001 or
// treemapper.app.example.com through.
const originOf = (url: string) => url.match(/^https?:\/\/[^/?#]+/i)?.[0].toLowerCase()

// The web app sends a signed-out page to /login, so going back from there only
// lands on /login again.
const isLoginPage = (url: string) => /^https?:\/\/[^/?#]+\/login(?:[/?#]|$)/i.test(url)

// How long the Copy link button shows its answer.
const COPY_RESULT_MS = 2000

const OverviewView = () => {
  const navigation = useNavigation()
  const webViewRef = useRef<WebView>(null)
  const projectId = useSelector(
    (state: RootState) => state.projectState.currentProject?.projectId,
  )
  const openAddTree = useAddTreeLink()
  // The page on screen, as a bare path: the user can move around in the web view.
  // Empty until the page reports an address.
  const [pagePath, setPagePath] = useState('')
  const [copyResult, setCopyResult] = useState<'copied' | 'failed' | null>(null)
  // null while the token is being checked, so the page never loads without it.
  const [token, setToken] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  // Part of the web view's key: trying again starts a fresh one.
  const [attempt, setAttempt] = useState(0)
  // Whether the page has an earlier page of its own to go back to.
  const [pageCanGoBack, setPageCanGoBack] = useState(false)

  useEffect(() => {
    let active = true
    // Renews only when the token is about to expire. A refresh that cannot
    // reach Auth0 returns null; the stored token may still be good.
    refreshSession({ minTtl: 5 * 60 }).then(fresh => {
      if (active) setToken(fresh || store.getState().appState.accessToken || '')
    })
    return () => { active = false }
  }, [])

  const pageSetupScript = useMemo(
    () => `
      (function() {
        // Only ever talk to our own dashboard.
        if (window.location.origin !== ${JSON.stringify(WEB_DASHBOARD_URL)}) return;
        // Tells the web side it is inside the app, so it leaves out its sidebar
        // (apps/web/src/lib/mobileApp.ts).
        window.__TREEMAPPER_APP__ = { embedded: true };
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

  // Back walks through the page's own history first. True when it did.
  const goBackInPage = useCallback(() => {
    if (!pageCanGoBack || failed || !webViewRef.current) return false
    webViewRef.current.goBack()
    return true
  }, [pageCanGoBack, failed])

  const goBack = () => {
    if (!goBackInPage()) navigation.goBack()
  }

  // Android's own back button and gesture follow the same rule.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', goBackInPage)
      return () => subscription.remove()
    }, [goBackInPage]),
  )

  const retry = () => {
    setFailed(false)
    setPageCanGoBack(false)
    setAttempt(n => n + 1)
  }

  const copyLink = async () => {
    const path = pagePath || pathFromWebUrl(webOverviewUrl(projectId))
    let copied = false
    try {
      copied = await Clipboard.setStringAsync(shareableWebUrl(path))
    } catch {
      // Shown below, the same as a refusal.
    }
    setCopyResult(copied ? 'copied' : 'failed')
  }

  // The button goes back to normal by itself.
  useEffect(() => {
    if (!copyResult) return
    const timer = setTimeout(() => setCopyResult(null), COPY_RESULT_MS)
    return () => clearTimeout(timer)
  }, [copyResult])

  const loader = (
    <View style={styles.overlay}>
      <ActivityIndicator size="large" color={Colors.NEW_PRIMARY} />
    </View>
  )

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <Header
        label={i18next.t('label.overview')}
        backFunc={goBack}
      />
      <View style={styles.page}>
        {token === null ? loader : (
          <WebView
            key={attempt}
            ref={webViewRef}
            source={{ uri: webOverviewUrl(projectId) }}
            injectedJavaScriptBeforeContentLoaded={pageSetupScript}
            // Our own links must reach the handler below; by default the web view
            // hands them to the system, which iOS may refuse.
            originWhitelist={['http://*', 'https://*', 'treemapper://*']}
            domStorageEnabled
            javaScriptEnabled
            startInLoadingState
            renderLoading={() => loader}
            onError={() => setFailed(true)}
            onNavigationStateChange={({ url, canGoBack }) => {
              setPageCanGoBack(canGoBack && !isLoginPage(url))
              if (originOf(url) !== WEB_DASHBOARD_URL) return
              // A login page is no use to share; the overview link is.
              setPagePath(isLoginPage(url) ? '' : pathFromWebUrl(url))
            }}
            onShouldStartLoadWithRequest={request => {
              // Links out of the dashboard open in the in-app browser. Frames
              // inside the page (iOS reports those too) are left alone.
              if (request.isTopFrame === false) return true
              // "Add your first tree" on an empty project.
              if (/^treemapper:/i.test(request.url)) {
                const addTree = parseAddTreeLink(request.url)
                if (addTree) openAddTree(addTree.projectId)
                return false
              }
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
      <View style={styles.banner}>
        <View style={styles.hint}>
          <Ionicons name="laptop-outline" size={20} color={Colors.NEW_PRIMARY} />
          <Text style={styles.hintText}>
            {i18next.t(copyResult === 'failed' ? 'label.overview_copy_error' : 'label.overview_copy_hint')}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.copyLink, copyResult === 'copied' && styles.copyLinkDone]}
          onPress={copyLink}
          activeOpacity={0.8}
          accessibilityRole="button"
        >
          <Ionicons
            name={copyResult === 'copied' ? 'checkmark' : 'copy-outline'}
            size={20}
            color={copyResult === 'copied' ? Colors.NEW_PRIMARY : Colors.WHITE}
          />
          <Text
            style={[styles.copyLinkText, copyResult === 'copied' && styles.copyLinkTextDone]}
            accessibilityLiveRegion="polite"
          >
            {i18next.t(copyResult === 'copied' ? 'label.overview_link_copied' : 'label.overview_copy_link')}
          </Text>
        </TouchableOpacity>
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
  banner: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 12,
    backgroundColor: Colors.WHITE,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.GRAY_LIGHT,
  },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  hintText: {
    flexShrink: 1,
    fontSize: Typography.FONT_SIZE_14,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    color: Colors.DARK_TEXT,
  },
  copyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
    borderRadius: 26,
    // Always there, so the button keeps its size when it changes color.
    borderWidth: 1,
    borderColor: Colors.NEW_PRIMARY,
    backgroundColor: Colors.NEW_PRIMARY,
  },
  copyLinkDone: {
    backgroundColor: Colors.LIGHT_PRIMARY,
  },
  copyLinkText: {
    fontSize: Typography.FONT_SIZE_16,
    fontFamily: Typography.FONT_FAMILY_BOLD,
    color: Colors.WHITE,
  },
  copyLinkTextDone: {
    color: Colors.NEW_PRIMARY,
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
