// Umami analytics. The tracker script is loaded by <UmamiAnalytics /> in the
// root layout, and only when both env vars below are set, so local dev and
// any build without them sends nothing.

export const UMAMI_SCRIPT_URL = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL ?? ''
export const UMAMI_WEBSITE_ID = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID ?? ''
// Optional comma-separated hostnames. When set, the tracker stays silent on
// any other host (preview deploys, localhost with prod values in .env).
export const UMAMI_DOMAINS = process.env.NEXT_PUBLIC_UMAMI_DOMAINS ?? ''

export const isAnalyticsEnabled = Boolean(UMAMI_SCRIPT_URL && UMAMI_WEBSITE_ID)

type EventData = Record<string, string | number | boolean | undefined>

type UmamiTracker = {
  track: (event: string, data?: Record<string, string | number | boolean>) => void
}

/**
 * Every Umami event the dashboard sends. The list and its meaning live in the
 * "TreeMapper Analytics Events" doc (D1-D25, N1-N9); keep the two in step.
 * Names are snake_case, matching the mobile PostHog events.
 */
export type AnalyticsEvent =
  // Sign-in and onboarding
  | 'signup_completed' // D1
  | 'login_completed' // D2
  | 'get_app_clicked' // D3
  | 'docs_clicked' // D4
  | 'onboarding_step_completed' // N1
  // Create project
  | 'project_created' // D5
  | 'project_create_failed' // D6
  // Sites
  | 'site_created' // D7
  | 'site_create_failed' // N2
  // Team and workspace
  | 'team_invite_sent' // D8
  | 'invite_link_created' // D9
  | 'invite_accepted' // D10
  | 'workspace_member_invited' // N3
  // Interventions and plots
  | 'intervention_recorded' // D11
  | 'intervention_create_failed' // N4
  | 'monitoring_plot_created' // D12
  // Bulk upload
  | 'template_downloaded' // D13
  | 'bulk_upload_step_completed' // D14
  | 'bulk_upload_failed' // N5
  | 'custom_format_help_clicked' // D15
  // Species
  | 'species_not_found' // D16
  | 'species_requested' // D17
  | 'species_added' // N6
  // Approvals, forms, devices
  | 'record_reviewed' // D18
  | 'form_published' // D19
  | 'push_notification_sent' // D20
  // Data Explorer and export
  | 'data_explorer_tab_opened' // D21
  | 'chart_downloaded' // D22
  | 'data_exported' // D23
  // Settings and public page
  | 'feature_toggled' // D24
  | 'public_page_enabled' // N7
  | 'public_page_theme_changed' // N8
  | 'public_page_layout_saved' // N9
  // Team features
  | 'leaderboard_opened' // D25

/** Trim an error into a short, PII-free reason string for event data. */
export function errorReason(err: unknown): string {
  const raw =
    err instanceof Error ? err.message : typeof err === 'string' ? err : 'unknown'
  return raw.slice(0, 80)
}

declare global {
  interface Window {
    umami?: UmamiTracker
  }
}

/**
 * Send a custom event to Umami. A no-op when analytics is off, before the
 * script has loaded, or when an ad blocker removed it.
 *
 * Never put personal data (emails, names, tokens) in `data`.
 */
export function trackEvent(event: AnalyticsEvent, data?: EventData) {
  if (typeof window === 'undefined') return
  try {
    // Drop undefined values so callers can pass optional fields as-is.
    const clean = data
      ? (Object.fromEntries(
          Object.entries(data).filter(([, v]) => v !== undefined),
        ) as Record<string, string | number | boolean>)
      : undefined
    window.umami?.track(event, clean)
  } catch {
    // Analytics must never break the app.
  }
}
