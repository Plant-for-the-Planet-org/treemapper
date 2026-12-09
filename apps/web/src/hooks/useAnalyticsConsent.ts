'use client'

import { useSyncExternalStore } from 'react'
import { getConsent, subscribeToConsent } from '@/lib/analytics/client'

/**
 * The person's analytics answer: 'pending' until they choose, then
 * 'granted' or 'denied'. 'unavailable' when analytics is off (no project
 * token) or on the server, so callers can hide anything about it.
 */
export function useAnalyticsConsent() {
  return useSyncExternalStore(subscribeToConsent, getConsent, () => 'unavailable' as const)
}
