import Script from 'next/script'
import {
  isAnalyticsEnabled,
  UMAMI_DOMAINS,
  UMAMI_SCRIPT_URL,
  UMAMI_WEBSITE_ID,
} from '@/lib/analytics'

/**
 * Loads the Umami tracker. Page views on client-side navigation are picked up
 * by the tracker itself (it hooks the History API), so no router listener is
 * needed here.
 *
 * `data-exclude-search` is load-bearing: the Auth0 callback lands on `?code=`
 * and invite links carry their params in the query string, and neither may
 * reach the analytics server.
 */
export default function UmamiAnalytics() {
  if (!isAnalyticsEnabled) return null

  return (
    <Script
      src={UMAMI_SCRIPT_URL}
      data-website-id={UMAMI_WEBSITE_ID}
      data-exclude-search="true"
      data-exclude-hash="true"
      data-do-not-track="true"
      {...(UMAMI_DOMAINS ? { 'data-domains': UMAMI_DOMAINS } : {})}
      strategy="afterInteractive"
    />
  )
}
