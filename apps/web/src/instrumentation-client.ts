// Next.js runs this file in the browser before the app becomes interactive.
// It is the one place PostHog starts; see src/lib/analytics/client.ts.
import { initAnalytics } from '@/lib/analytics/client'

initAnalytics()
