// The web dashboard's event catalogue, with the properties each event takes.
// track() in ./client.ts only accepts names and shapes from here, so a typo
// or a missing property fails type checking instead of splitting a chart.
//
// Names are snake_case and immutable: PostHog keys on the string, so renaming
// one splits the funnel and orphans old data. Add new ones; never rename.
// Where an event means the same thing on mobile (project_created,
// monitoring_plot_created), it keeps the mobile name, and the `platform`
// property every web event carries ('web') tells the two apart.
//
// Values are snake_case too ('trying_it_out', not 'trying it out'), and
// yes/no properties are booleans.
//
// Ids in comments (D1, N1, ...) refer to the tracking plan. Not built on this
// branch: N3 (the workspace Members page has no invite), N7-N9 (no Impact
// Page here).

export type AuthMethod = 'email' | 'google' | 'apple' | 'facebook' | 'other'
// 'product_page' is in the plan, but signed-out people cannot reach the
// product page on this branch, so nobody signs up from it yet.
export type SignupSource = 'invite' | 'direct'
export type ProjectRole = 'owner' | 'admin' | 'contributor' | 'observer'
export type ProjectPurpose = 'planet_platform' | 'private_use' | 'trying_it_out'
export type CreateFlow = 'onboarding' | 'add_project'
export type BulkUploadFlow = 'template' | 'custom_format'
export type ExportFormat = 'excel' | 'csv' | 'json' | 'geojson'

export interface AnalyticsEventProps {
  // ── Sign-in ───────────────────────────────────────────────────────────────
  /** D1: a new account was made (see ./signIn.ts for how that is known). */
  signup_completed: { method: AuthMethod; source: SignupSource }
  /** D2: a fresh sign-in finished. A restored session does not count. */
  login_completed: { method: AuthMethod }
  /** D3: a Google Play or App Store badge was clicked. */
  get_app_clicked: { store: 'google_play' | 'app_store'; source: 'login' | 'product_page' }
  /** D4: a documentation link was clicked. */
  docs_clicked: { source: 'login' | 'product_page' | 'sidebar' }

  // ── Onboarding ────────────────────────────────────────────────────────────
  /**
   * N1: a step on /onboard was done. In order: join_offer (only when their
   * email domain matches a project; `skipped` if they made their own
   * instead), project_setup, about_you (private plan only), done.
   */
  onboarding_step_completed: {
    step: 'join_offer' | 'project_setup' | 'about_you' | 'done'
    skipped?: boolean
    plan?: ProjectPurpose
  }

  // ── Projects ──────────────────────────────────────────────────────────────
  /** D5: a project was made, in first-time onboarding or later. */
  project_created: { purpose: ProjectPurpose; flow: CreateFlow }
  /** D6: making a project failed. */
  project_create_failed: { reason: string; flow: CreateFlow }

  // ── Sites ─────────────────────────────────────────────────────────────────
  /**
   * D7: a site was saved. `method` is how the boundary was given. Typed-in
   * coordinates count as drawn: the map closes that shape too, and cannot
   * tell the two apart yet.
   */
  site_created: { method: 'drawn' | 'uploaded'; site_type: string }
  /** N2: saving a site failed. */
  site_create_failed: { method: 'drawn' | 'uploaded' | 'none'; reason: string }

  // ── Team ──────────────────────────────────────────────────────────────────
  /** D8: a project invitation was sent. */
  team_invite_sent: { role: string; has_message: boolean }
  /** D9: a bulk invite link was made. */
  invite_link_created: { domain_restricted: boolean }
  /** D10: an invited person joined. `domain` is join by email domain. */
  invite_accepted: { role: string | null; via: 'email' | 'link' | 'domain' }

  // ── Interventions and plots ───────────────────────────────────────────────
  /** D11: an intervention was saved on the web. */
  intervention_recorded: { type: string; planning_mode: boolean }
  /** N4: saving an intervention failed. */
  intervention_create_failed: { type: string; planning_mode: boolean; reason: string }
  /**
   * D12: a monitoring plot was saved on the web. `method` is how the
   * boundary was given; the two sheet flags say whether tree or observation
   * spreadsheets came with it.
   */
  monitoring_plot_created: {
    plot_type: string
    method: 'map' | 'file'
    shape: string
    tree_sheet: boolean
    observation_sheet: boolean
  }

  // ── Bulk upload ───────────────────────────────────────────────────────────
  /** D13: a "Template" download was clicked. */
  template_downloaded: { kind: 'interventions' | 'plot' | 'plot_trees' | 'plot_observations' }
  /**
   * D14: a bulk upload step was done. On `success`, error_count is the rows
   * the server refused (a partial upload).
   */
  bulk_upload_step_completed: {
    step: 'site' | 'upload' | 'validate' | 'success'
    flow: BulkUploadFlow
    error_count?: number
  }
  /**
   * N5: a step failed. On `validate`, error_count is the rows with errors,
   * and the person may still fix the file and carry on.
   */
  bulk_upload_failed: {
    step: 'upload' | 'validate' | 'submit'
    flow: BulkUploadFlow
    reason: string
    error_count?: number
  }
  /** D15: "Upload data as GeoJSON, KML or your own format" was clicked. */
  custom_format_help_clicked: undefined

  // ── Species ───────────────────────────────────────────────────────────────
  /** D16: a species search on the Species page found nothing. */
  species_not_found: undefined
  /** D17: "Request this species" was clicked. */
  species_requested: undefined
  /**
   * N6: a species was added to the project's list. There is no workspace
   * species list on this branch, so scope is always 'project' for now.
   */
  species_added: { scope: 'project' }

  // ── Approvals ─────────────────────────────────────────────────────────────
  /**
   * D18: a card was approved or rejected. The API also takes
   * changes_requested ("sent back"), but no screen offers it yet.
   */
  record_reviewed: {
    decision: 'approved' | 'rejected' | 'changes_requested'
    entity: 'intervention' | 'site'
    scope: 'project' | 'workspace'
  }

  // ── Forms ─────────────────────────────────────────────────────────────────
  /** D19: a form was published. field_count is a range, not the exact count. */
  form_published: {
    field_count: '0' | '1-5' | '6-10' | '11-20' | '21+'
    placement: 'all' | 'none' | 'specific'
    intervention_types: 'all' | 'specific'
  }

  // ── Devices ───────────────────────────────────────────────────────────────
  /** D20: a push notification went out (to some or all of its phones). */
  push_notification_sent: { recipients: 'fleet' | 'selected'; partial: boolean }

  // ── Data Explorer ─────────────────────────────────────────────────────────
  /** D21: a Data Explorer tab was opened, including the first on load. */
  data_explorer_tab_opened: {
    tab: 'overview' | 'map' | 'species' | 'team' | 'sites' | 'export'
  }
  /** D22: "Download" on a chart was clicked. */
  chart_downloaded: { chart: string; format: 'csv' | 'png' | 'svg' }

  // ── Exports ───────────────────────────────────────────────────────────────
  /** D23: any data export was run. `source` is the screen it ran from. */
  data_exported: {
    what:
      | 'interventions'
      | 'species'
      | 'team'
      | 'sites'
      | 'activity_log'
      | 'projects'
      | 'treematch'
      | 'intervention'
      | 'satellite_count'
    format: ExportFormat
    source: string
    include_trees?: boolean
  }

  // ── Project settings ──────────────────────────────────────────────────────
  /**
   * D24: a feature was switched on or off and saved. The bulk upload switch
   * in Settings is not saved anywhere yet, so it is not tracked.
   */
  feature_toggled: {
    feature: 'approval_board' | 'project_api'
    state: 'on' | 'off'
  }

  // ── Leaderboard ───────────────────────────────────────────────────────────
  /** D25: the leaderboard was opened. */
  leaderboard_opened: { period: 'all_time' | 'this_year' | 'this_month' }
}

export type AnalyticsEventName = keyof AnalyticsEventProps
