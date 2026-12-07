import type { GuideDefinition, GuideStep } from './guideStore'

/**
 * Every "Show me how" walkthrough, as data.
 *
 * Read `guideStore.ts` first: a step is picked by the screen the user is on
 * plus the conditions below, never by counting presses. That is why each step
 * lists its `screens`, and why steps on one screen are told apart by a
 * condition (`showWhen` / `doneWhen`) rather than by order alone.
 *
 * Adding a walkthrough: write its steps here, report any condition it needs
 * from the screen that knows it (`useGuideSignal` / `guideEvent`), wrap
 * anything it should point at in `<GuideTarget>`, and add a catalogue entry in
 * `hooks/useTourCatalog.ts`.
 */

/** Ids shared by `<GuideTarget>` wrappers and the steps that ring them. */
export const GUIDE_TARGETS = {
  PROJECT_PICKER: 'guide-project-picker',
  ADD_BUTTON: 'guide-add-button',
  ADD_SINGLE_TREE: 'guide-add-single-tree',
  ADD_MULTI_TREE: 'guide-add-multi-tree',
  ADD_PLOT: 'guide-add-plot',
  ADD_SITE: 'guide-add-site',
  POINT_MAP: 'guide-point-map',
  POINT_CONFIRM: 'guide-point-confirm',
  SPECIES_LIST: 'guide-species-list',
  TOTAL_TREES_CONTINUE: 'guide-total-trees-continue',
  PREVIEW_SAVE: 'guide-preview-save',
  POLYGON_MAP: 'guide-polygon-map',
  POLYGON_FOOTER: 'guide-polygon-footer',
  SPECIES_SEARCH_BAR: 'guide-species-search-bar',
  SPECIES_SEARCH_INPUT: 'guide-species-search-input',
  SPECIES_SEARCH_FAVOURITE: 'guide-species-search-favourite',
  SPECIES_SEARCH_BACK: 'guide-species-search-back',
  SPECIES_PROJECT_FILTER: 'guide-species-project-filter',
  SPECIES_CARD_FAVOURITE: 'guide-species-card-favourite',
  SPECIES_CARD: 'guide-species-card',
  SPECIES_INFO_PHOTO: 'guide-species-info-photo',
  SPECIES_INFO_DETAILS: 'guide-species-info-details',
  PLOT_SETTINGS: 'guide-plot-settings',
  PLOT_SETTINGS_CONTINUE: 'guide-plot-settings-continue',
  PLOT_FORM: 'guide-plot-form',
  PLOT_FORM_CREATE: 'guide-plot-form-create',
  PLOT_MAP: 'guide-plot-map',
  PLOT_MAP_CONFIRM: 'guide-plot-map-confirm',
  PLOT_TABS: 'guide-plot-tabs',
  PLOT_ADD_PLANTS: 'guide-plot-add-plants',
  SITE_DETAILS: 'guide-site-details',
  SITE_STATUS: 'guide-site-status',
  SITE_DRAW: 'guide-site-draw',
  SITE_MAP: 'guide-site-map',
  SITE_FOOTER: 'guide-site-footer',
  SITE_SAVE: 'guide-site-save',
  REMEASURE_TREE: 'guide-remeasure-tree',
  REMEASURE_ALIVE: 'guide-remeasure-alive',
  REMEASURE_MEASURE: 'guide-remeasure-measure',
  REMEASURE_SAVE: 'guide-remeasure-save',
  SYNC_TILE: 'guide-sync-tile',
  SYNC_INFO: 'guide-sync-info',
  SYNC_TAB: 'guide-sync-tab',
  SYNC_FILTER: 'guide-sync-filter',
  SYNC_CARD: 'guide-sync-card',
  OFFLINE_ADD: 'guide-offline-add',
  OFFLINE_MAP: 'guide-offline-map',
  OFFLINE_SAVE: 'guide-offline-save',
} as const

/**
 * Conditions screens report. Signals (`useGuideSignal`) are live state and
 * clear when their screen unmounts; events (`guideEvent`) are one-shot and
 * last until the walkthrough ends.
 */
export const GUIDE_FACTS = {
  // Signals
  /** A project is chosen, or the user is signed out and needs none. */
  PROJECT_READY: 'project-ready',
  ADD_MENU_OPEN: 'add-menu-open',
  POINT_PLACED: 'point-placed',
  POLYGON_READY: 'polygon-ready',
  SPECIES_RESULTS: 'species-results',
  SPECIES_FILTER_SHOWN: 'species-filter-shown',
  PLOT_DRAWN: 'plot-drawn',
  SITE_MAP_OPEN: 'site-map-open',
  SITE_SHAPE_DRAWN: 'site-shape-drawn',
  SITE_CORNERS_READY: 'site-corners-ready',
  // Events
  INTERVENTION_SAVED: 'intervention-saved',
  SPECIES_ADDED: 'species-added',
  SITE_CREATED: 'site-created',
  TREE_REMEASURED: 'tree-remeasured',
  OFFLINE_AREA_SAVED: 'offline-area-saved',
} as const

const F = GUIDE_FACTS
const T = GUIDE_TARGETS

// The home screen's map tab. `Home` covers the moment before the tab
// navigator has reported its own state.
const HOME = ['Map', 'Home'] as const

/** The opening of every flow that starts from the "+" button. */
const startFromAddMenu = (
  prefix: string,
  option: { target: string; title: string; body: string },
  withProject: boolean,
): GuideStep[] => [
  ...(withProject
    ? [
        {
          id: `${prefix}-project`,
          screens: HOME,
          title: 'tour_project_title',
          body: 'tour_project_desc',
          target: T.PROJECT_PICKER,
          doneWhen: F.PROJECT_READY,
          // The project list opens as a sheet from the bottom.
          placement: 'top' as const,
        },
      ]
    : []),
  {
    id: `${prefix}-add`,
    screens: HOME,
    title: 'tour_add_title',
    body: 'tour_add_desc',
    target: T.ADD_BUTTON,
    doneWhen: F.ADD_MENU_OPEN,
  },
  {
    id: `${prefix}-option`,
    screens: HOME,
    title: option.title,
    body: option.body,
    target: option.target,
    showWhen: F.ADD_MENU_OPEN,
    // The menu rises from the bottom and would sit under the card.
    placement: 'top',
  },
]

/**
 * The screens a tree passes through after its species is chosen. Shared by
 * the single tree flow and the sample trees of the area flow.
 */
const treeDetailSteps = (prefix: string): GuideStep[] => [
  {
    id: `${prefix}-photo`,
    screens: ['TakePicture'],
    title: 'guide_photo_title',
    body: 'guide_photo_desc',
    // The shutter is at the bottom.
    placement: 'top',
  },
  {
    id: `${prefix}-measure`,
    screens: ['AddMeasurement'],
    title: 'guide_measure_title',
    body: 'guide_measure_desc',
    placement: 'top',
  },
  {
    id: `${prefix}-review`,
    screens: ['ReviewTreeDetails'],
    title: 'guide_review_title',
    body: 'guide_review_desc',
  },
]

const finishWithSave = (prefix: string): GuideStep[] => [
  {
    id: `${prefix}-form`,
    screens: ['DynamicForm'],
    title: 'guide_form_title',
    body: 'guide_form_desc',
    placement: 'top',
  },
  {
    id: `${prefix}-save`,
    screens: ['InterventionPreview'],
    title: 'tour_save_title',
    body: 'tour_save_desc',
    target: T.PREVIEW_SAVE,
  },
]

const pointSteps = (prefix: string): GuideStep[] => [
  {
    id: `${prefix}-map-tap`,
    screens: ['PointMarker'],
    title: 'tour_map_tap_title',
    body: 'tour_map_tap_desc',
    doneWhen: F.POINT_PLACED,
    placement: 'top',
  },
  {
    id: `${prefix}-confirm`,
    screens: ['PointMarker'],
    title: 'tour_confirm_location_title',
    body: 'tour_confirm_location_desc',
    target: T.POINT_CONFIRM,
    placement: 'top',
  },
]

const speciesSearchStep = (prefix: string): GuideStep => ({
  id: `${prefix}-species-search`,
  screens: ['SpeciesSearch'],
  title: 'guide_species_search_title',
  body: 'guide_species_search_desc',
  placement: 'top',
})

export const buildSingleTreeGuide = (needsProject: boolean): GuideDefinition => ({
  id: 'single-tree',
  name: 'tour_single_tree_name',
  steps: [
    ...startFromAddMenu(
      'single',
      { target: T.ADD_SINGLE_TREE, title: 'tour_single_tree_title', body: 'tour_single_tree_desc' },
      needsProject,
    ),
    ...pointSteps('single'),
    {
      id: 'single-species',
      screens: ['ManageSpecies'],
      title: 'tour_species_title',
      body: 'tour_species_desc',
      target: T.SPECIES_SEARCH_BAR,
    },
    speciesSearchStep('single'),
    ...treeDetailSteps('single'),
    ...finishWithSave('single'),
  ],
  // `InterventionForm` replaces itself with the map before it paints.
  quietScreens: ['InterventionForm'],
  finishWhen: F.INTERVENTION_SAVED,
  doneTitle: 'guide_tree_done_title',
  doneBody: 'guide_tree_done_desc',
})

export const buildMultiTreeGuide = (needsProject: boolean): GuideDefinition => ({
  id: 'multi-tree',
  name: 'tour_multi_tree_name',
  steps: [
    ...startFromAddMenu(
      'multi',
      { target: T.ADD_MULTI_TREE, title: 'multi_tour_option_title', body: 'multi_tour_option_desc' },
      needsProject,
    ),
    {
      id: 'multi-mark',
      screens: ['PolygonMarker'],
      title: 'multi_tour_mark_title',
      body: 'multi_tour_mark_desc',
      doneWhen: F.POLYGON_READY,
      placement: 'top',
    },
    {
      id: 'multi-complete',
      screens: ['PolygonMarker'],
      title: 'multi_tour_complete_title',
      body: 'multi_tour_complete_desc',
      target: T.POLYGON_FOOTER,
      placement: 'top',
    },
    {
      id: 'multi-species',
      screens: ['ManageSpecies'],
      title: 'multi_tour_species_title',
      body: 'multi_tour_species_desc',
      target: T.SPECIES_SEARCH_BAR,
    },
    speciesSearchStep('multi'),
    {
      id: 'multi-trees',
      screens: ['TotalTrees'],
      title: 'multi_tour_trees_title',
      body: 'multi_tour_trees_desc',
      target: T.TOTAL_TREES_CONTINUE,
    },
    // Sample trees, if the user chooses to add some. Each one is placed,
    // photographed and measured like a single tree.
    ...pointSteps('multi-sample'),
    ...treeDetailSteps('multi'),
    ...finishWithSave('multi'),
  ],
  quietScreens: ['InterventionForm'],
  finishWhen: F.INTERVENTION_SAVED,
  doneTitle: 'guide_area_done_title',
  doneBody: 'guide_area_done_desc',
})

export const buildManageSpeciesGuide = (): GuideDefinition => ({
  id: 'manage-species',
  name: 'tour_species_name',
  steps: [
    {
      id: 'species-search',
      screens: ['ManageSpecies'],
      title: 'species_tour_search_title',
      body: 'species_tour_search_desc',
      target: T.SPECIES_SEARCH_BAR,
      doneWhen: F.SPECIES_ADDED,
    },
    {
      id: 'species-type',
      screens: ['SpeciesSearch'],
      title: 'species_tour_type_title',
      body: 'species_tour_type_desc',
      target: T.SPECIES_SEARCH_INPUT,
      doneWhen: [F.SPECIES_RESULTS, F.SPECIES_ADDED],
      placement: 'bottom',
    },
    {
      id: 'species-favourite',
      screens: ['SpeciesSearch'],
      title: 'species_tour_favourite_title',
      body: 'species_tour_favourite_desc',
      target: T.SPECIES_SEARCH_FAVOURITE,
      doneWhen: F.SPECIES_ADDED,
    },
    {
      id: 'species-back',
      screens: ['SpeciesSearch'],
      title: 'species_tour_back_title',
      body: 'species_tour_back_desc',
      target: T.SPECIES_SEARCH_BACK,
    },
    {
      id: 'species-filter',
      screens: ['ManageSpecies'],
      title: 'species_tour_filter_title',
      body: 'species_tour_filter_desc',
      target: T.SPECIES_PROJECT_FILTER,
      showWhen: F.SPECIES_FILTER_SHOWN,
      acknowledge: true,
    },
    {
      id: 'species-remove',
      screens: ['ManageSpecies'],
      title: 'species_tour_remove_title',
      body: 'species_tour_remove_desc',
      target: T.SPECIES_CARD_FAVOURITE,
      acknowledge: true,
    },
    {
      id: 'species-open',
      screens: ['ManageSpecies'],
      title: 'species_tour_open_title',
      body: 'species_tour_open_desc',
      target: T.SPECIES_CARD,
    },
    {
      id: 'species-photo',
      screens: ['SpeciesInfo'],
      title: 'species_tour_photo_title',
      body: 'species_tour_photo_desc',
      target: T.SPECIES_INFO_PHOTO,
      acknowledge: true,
    },
    {
      id: 'species-camera',
      screens: ['TakePicture'],
      title: 'guide_species_camera_title',
      body: 'guide_species_camera_desc',
      placement: 'top',
    },
    {
      id: 'species-details',
      screens: ['SpeciesInfo'],
      title: 'species_tour_details_title',
      body: 'species_tour_details_desc',
      target: T.SPECIES_INFO_DETAILS,
      finish: true,
    },
  ],
  doneTitle: 'guide_species_done_title',
  doneBody: 'guide_species_done_desc',
})

export const buildMonitoringPlotGuide = (): GuideDefinition => ({
  id: 'monitoring-plot',
  name: 'tour_plot_name',
  steps: [
    ...startFromAddMenu(
      'plot',
      { target: T.ADD_PLOT, title: 'plot_tour_option_title', body: 'plot_tour_option_desc' },
      false,
    ),
    {
      id: 'plot-settings',
      screens: ['CreatePlot'],
      title: 'plot_tour_settings_title',
      body: 'plot_tour_settings_desc',
      target: T.PLOT_SETTINGS_CONTINUE,
      placement: 'top',
    },
    {
      id: 'plot-form',
      screens: ['CreatePlotDetail'],
      title: 'plot_tour_form_title',
      body: 'plot_tour_form_desc',
      target: T.PLOT_FORM_CREATE,
      placement: 'top',
    },
    {
      id: 'plot-center',
      screens: ['CreatePlotMap'],
      title: 'plot_tour_center_title',
      body: 'plot_tour_center_desc',
      doneWhen: F.PLOT_DRAWN,
      placement: 'top',
    },
    {
      id: 'plot-confirm',
      screens: ['CreatePlotMap'],
      title: 'plot_tour_confirm_title',
      body: 'plot_tour_confirm_desc',
      target: T.PLOT_MAP_CONFIRM,
      placement: 'top',
    },
    {
      id: 'plot-overview',
      screens: ['PlotDetails'],
      title: 'plot_tour_plants_title',
      body: 'plot_tour_plants_desc',
      target: T.PLOT_ADD_PLANTS,
      placement: 'top',
      finish: true,
    },
  ],
  doneTitle: 'guide_plot_done_title',
  doneBody: 'guide_plot_done_desc',
})

export const buildCreateSiteGuide = (): GuideDefinition => ({
  id: 'create-site',
  name: 'tour_site_name',
  steps: [
    ...startFromAddMenu(
      'site',
      { target: T.ADD_SITE, title: 'site_tour_option_title', body: 'site_tour_option_desc' },
      false,
    ),
    {
      id: 'site-details',
      screens: ['ProjectSites'],
      title: 'site_tour_details_title',
      body: 'site_tour_details_desc',
      target: T.SITE_DRAW,
      showWhen: `!${F.SITE_MAP_OPEN}`,
      doneWhen: F.SITE_SHAPE_DRAWN,
    },
    {
      id: 'site-mark',
      screens: ['ProjectSites'],
      title: 'site_tour_mark_title',
      body: 'site_tour_mark_desc',
      showWhen: F.SITE_MAP_OPEN,
      doneWhen: F.SITE_CORNERS_READY,
      placement: 'top',
    },
    {
      id: 'site-complete',
      screens: ['ProjectSites'],
      title: 'site_tour_complete_title',
      body: 'site_tour_complete_desc',
      target: T.SITE_FOOTER,
      showWhen: F.SITE_MAP_OPEN,
      placement: 'top',
    },
    {
      id: 'site-save',
      screens: ['ProjectSites'],
      title: 'site_tour_save_title',
      body: 'site_tour_save_desc',
      target: T.SITE_SAVE,
      showWhen: `!${F.SITE_MAP_OPEN}`,
      placement: 'top',
    },
  ],
  finishWhen: F.SITE_CREATED,
  doneTitle: 'guide_site_done_title',
  doneBody: 'guide_site_done_desc',
})

export const buildRemeasureGuide = (): GuideDefinition => ({
  id: 'remeasure',
  name: 'tour_remeasure_name',
  steps: [
    {
      id: 'remeasure-tree',
      screens: ['InterventionPreview'],
      title: 'remeasure_tour_tree_title',
      body: 'remeasure_tour_tree_desc',
      target: T.REMEASURE_TREE,
    },
    {
      id: 'remeasure-alive',
      screens: ['TreeRemeasurement'],
      title: 'remeasure_tour_alive_title',
      body: 'remeasure_tour_alive_desc',
      target: T.REMEASURE_ALIVE,
      acknowledge: true,
    },
    {
      id: 'remeasure-measure',
      screens: ['TreeRemeasurement'],
      title: 'remeasure_tour_measure_title',
      body: 'remeasure_tour_measure_desc',
      target: T.REMEASURE_SAVE,
      placement: 'top',
    },
    {
      id: 'remeasure-photo',
      screens: ['TakePicture'],
      title: 'guide_photo_title',
      body: 'guide_photo_desc',
      placement: 'top',
    },
  ],
  finishWhen: F.TREE_REMEASURED,
  doneTitle: 'guide_remeasure_done_title',
  doneBody: 'guide_remeasure_done_desc',
})

export const buildSyncGuide = (): GuideDefinition => ({
  id: 'sync',
  name: 'tour_sync_name',
  steps: [
    {
      id: 'sync-tile',
      screens: HOME,
      title: 'sync_tour_tile_title',
      body: 'sync_tour_tile_desc',
      target: T.SYNC_TILE,
      acknowledge: true,
    },
    {
      id: 'sync-info',
      screens: HOME,
      title: 'sync_tour_info_title',
      body: 'sync_tour_info_desc',
      target: T.SYNC_INFO,
      acknowledge: true,
    },
    {
      id: 'sync-tab',
      screens: HOME,
      title: 'sync_tour_tab_title',
      body: 'sync_tour_tab_desc',
      target: T.SYNC_TAB,
    },
    {
      id: 'sync-filter',
      screens: ['Interventions'],
      title: 'sync_tour_filter_title',
      body: 'sync_tour_filter_desc',
      target: T.SYNC_FILTER,
      acknowledge: true,
    },
    {
      id: 'sync-card',
      screens: ['Interventions'],
      title: 'sync_tour_card_title',
      body: 'sync_tour_card_desc',
      target: T.SYNC_CARD,
      finish: true,
    },
  ],
  doneTitle: 'guide_sync_done_title',
  doneBody: 'guide_sync_done_desc',
})

export const buildOfflineMapGuide = (): GuideDefinition => ({
  id: 'offline-maps',
  name: 'tour_offline_name',
  steps: [
    {
      id: 'offline-add',
      screens: ['OfflineMap'],
      title: 'offline_tour_add_title',
      body: 'offline_tour_add_desc',
      target: T.OFFLINE_ADD,
      placement: 'top',
    },
    {
      id: 'offline-frame',
      screens: ['OfflineMapSelection'],
      title: 'offline_tour_pan_title',
      body: 'offline_tour_pan_desc',
      acknowledge: true,
      placement: 'top',
    },
    {
      id: 'offline-save',
      screens: ['OfflineMapSelection'],
      title: 'offline_tour_save_title',
      body: 'offline_tour_save_desc',
      target: T.OFFLINE_SAVE,
      placement: 'top',
    },
  ],
  finishWhen: F.OFFLINE_AREA_SAVED,
  doneTitle: 'guide_offline_done_title',
  doneBody: 'guide_offline_done_desc',
})
