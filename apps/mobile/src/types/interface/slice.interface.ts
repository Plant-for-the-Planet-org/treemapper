import { LocationProvenance } from 'src/gps/provenance'
import { ProjectToFetch } from 'src/utils/helpers/interventionHelper/recordDownload'
import { AppMode, FIX_REQUIRED, HISTORY_STATUS, INTERVENTION_FILTER, INTERVENTION_STATUS, INTERVENTION_TYPE, LAST_SCREEN, LOG_LEVELS, LOG_TYPES, MAP_BOUNDS, MAP_VIEW, OBSERVATION_TYPE, PLOT_COMPLEXITY, PLOT_PLANT, PLOT_PLANT_STATUS, PLOT_SHAPE, PLOT_TYPE } from '../type/app.type'
import { IScientificSpecies } from './app.interface'
import { FormElement, MainForm } from './form.interface'


export interface AppInitialState {
  isLoggedIn: boolean
  accessToken: string
  idToken: string
  expiringAt: number
  speciesSync: boolean
  serverInterventionAdded: boolean,
  lastServerInterventionpage: string
  intervention_updated: number
  userSpecies: boolean,
  refreshToken: string,
  lastSyncDate: number,
  speciesLocalURL: string
  dataMigrated: boolean
  updateAppCount: number,
  refetchProject: string,
  // The projects of the last check (hooks/useGoneProjects). Missing until the first.
  knownProjectIds?: string[]
  // Projects joined since then, until all their records are here.
  projectsToFetch?: ProjectToFetch[]
  // Records stored by a scan for new ones that was cut off (see recordDownload).
  unfinishedScan?: string[]
  imageSize: number,
  userProjectSpecies: IScientificSpecies[]
  seenTours: Record<string, boolean>
  // Whether the person lets us tie analytics to their account. 'unset' until
  // they answer the first-launch prompt. Anonymous analytics run either way.
  analyticsConsent: AnalyticsConsent
  // Drives when the store's own review card is requested. Device-level, so it
  // survives logout like seenTours and analyticsConsent do.
  rating: AppRatingState
  // The person's own Simple/Full choice. null means "use the project default".
  // Device-level, so it survives logout like seenTours does.
  appModeOverride: AppMode | null
  // Show site grids on the home map. Device-level, survives logout. Optional
  // because installs from before it rehydrate without the key: read
  // `!== false`, so a missing value means on.
  showSiteGrid?: boolean
}

export type AnalyticsConsent = 'unset' | 'granted' | 'denied'

export interface AppRatingState {
  // Count of "happy moments" (an intervention saved, a tree remeasured).
  eventCount: number
  // Epoch ms the review card was last requested. 0 = never. The store decides
  // whether the card really showed and never tells us.
  lastAskedAt: number
  // Epoch ms of the first launch that recorded activity. 0 = not yet. Installs
  // from before this field start counting from their first launch after it.
  firstSeenAt: number
  // Number of different calendar days the app was opened.
  activeDays: number
  // Local day key (YYYY-MM-DD) of the last counted day, so one day counts once.
  lastActiveDay: string
  // Set only by the retired "Enjoying TreeMapper?" pre-prompt: the person was
  // sent to the store, or said they were not enjoying the app. Nothing writes
  // these any more, but an old install that has one set is never asked again.
  hasRated: boolean
  dontAskAgain: boolean
}

export interface SyncSlice {
  syncRequired: boolean
  isSyncing: boolean
  message: string
  intervention: InterventionData[]
  species: IScientificSpecies[]
  sampleTrees: SampleTree[]
}

export interface MonitoringPlotSlice {
  lastUpdateAt: number
  updateScreen: string
}

export interface SyncInfoData {
  type: 'INTERVENTION' | "SAMPLE_TREE" | "IMAGES" | "SPECIES" | "REMEASUREMENT"
  message: string,
  status: "SYNCING" | "FAILED" | "UPLOADED" | 'ADDED',
  id: string,
  error: string
}
// The project a new user may join through their email domain, as returned by
// GET /domain-join/match. The server decides who qualifies.
export interface DomainJoinMatch {
  projectUid: string
  projectName: string
  projectImage: string | null
  projectDescription: string | null
  workspaceUid: string
  workspaceName: string
  domain: string
  memberCount: number
}

export interface TempStateSlice {
  webAuthLoading: boolean
  synData: SyncInfoData[]
  selectedId: string,
  speciesDownloading: boolean
  speciesWriting: boolean,
  inviteId: string,
  handledInviteIds: string[],
  speciesUpdatedAt: number
  refreshProject: string
  // True when the last successful project fetch held no project other than
  // the user's personal one (the app makes that one on its own while syncing
  // unassigned data). Domain join checks for an offer only then.
  noTeamProjects: boolean
  domainJoinMatch: DomainJoinMatch | null
  domainJoinVisible: boolean
}

export interface OldSampleTree {
  latitude: number
  longitude: number
  deviceLatitude: number
  deviceLongitude: number
  locationAccuracy: number
  imageUrl: string
  cdnImageUrl: string
  specieId: string
  specieName: string
  specieDiameter: number
  specieHeight: number
  tagId: string
  status: string
  plantationDate: string
  locationId: string
  treeType: string
  additionalDetails: Array<{
    key: string
    value: string
    accessType: string
  }>
  appMetadata: string
  hid: string
}

export interface BodyPayload<T = null> {
  error: string;
  message: string;
  fixRequired: FIX_REQUIRED;
  pData: T;
  historyID?: string
  treeID?: string
}

export interface CountryCode {
  countryCode: string;
  countryName: string;
  currencyCode: string;
  currencyCountryFlag: string;
  currencyName: string;
}
export interface Inventory {
  inventory_id: string
  plantation_date: string
  treeType: string
  status: string
  projectId: string
  donationType: string
  locateTree: string
  lastScreen: string
  species: Array<{
    aliases: string
    treeCount: number
    id: string
  }>
  polygons: Array<{
    type: string
    coordinates: Array<{
      latitude: number,
      longitude: number
      imageUrl: string
      cdnImageUrl: string
      currentloclat: number
      currentloclong: number
      isImageUploaded: boolean
      coordinateID: string
    }>
  }>
  specieDiameter: number
  specieHeight: number
  tagId: number
  registrationDate: string
  sampleTreesCount: number
  sampleTrees: OldSampleTree[]
  completedSampleTreesCount: number
  uploadedSampleTreesCount: number
  locationId: string
  additionalDetails: Array<{
    key: string
    value: string
    accessType: string
  }>
  appMetadata: string
  hid: string
  originalGeometry: string
}



export interface MapBoundSlice {
  bounds: number[]
  key: MAP_BOUNDS
}

export interface DisplayMapSlice {
  selectedIntervention: string
  showCarousel: boolean
  activeIndex: number
  adjacentIntervention: InterventionData[],
  showOverlay: boolean
  activeInterventionIndex: number
  interventionFilter: INTERVENTION_FILTER
  selectedFilters: INTERVENTION_TYPE[]
  mainMapView: MAP_VIEW
  showPlots: boolean
  onlyRemeasurement: boolean,
  toggleProjectModal: boolean
  lastProjectAdded: number
}

export interface ProjectStateSlice {
  projectAdded: boolean
  errorOccurred: boolean
  currentProject: {
    projectName: string
    projectId: string
  }
  projectSite: {
    siteName: string
    siteId: string
  }
  // Default view per project id, as set by the project admin on the dashboard.
  // Filled from the project list; a project missing here has no default yet.
  projectAppModes: Record<string, AppMode>
}

export type LocationPermissionStatus = 'undetermined' | 'granted' | 'denied'

// iOS 14+ and Android 12+ let the user grant approximate location while still
// reporting the permission as granted. 'reduced' caps accuracy at roughly
// 1-5 km whatever we ask the location manager for.
export type LocationAccuracyAuthorization = 'full' | 'reduced' | 'unknown'

export interface GpsSliceInitialState {
  // GeoJSON order: [longitude, latitude].
  user_location: number[],
  accuracy: number,
  permission_status: LocationPermissionStatus
  accuracy_authorization: LocationAccuracyAuthorization
  services_enabled: boolean
  // Epoch ms of the fix currently in the store, null when we have none.
  last_fix_at: number | null
  // Android only. iOS never reports which providers CoreLocation is using, so
  // both stay true there rather than pretending we looked.
  gps_provider_available: boolean
  network_provider_available: boolean
  // Android only: the current fix came from a mock location provider.
  is_mocked: boolean
}

export interface TakePictureInitialState {
  url: string
  id: string
  width: number
  height: number
}

export interface FormValues {
  key: string
  value: string
  display: boolean
  unit: string
  priority: 'low' | 'medium' | 'high'
}

export interface RegisterFormSliceInitialState {
  form_id: string
  key: INTERVENTION_TYPE
  title: string
  intervention_date: number
  skip_intervention_form: boolean
  user_type: string
  project_id: string
  project_name: string
  site_id: string
  site_name: string
  can_be_entire_site: boolean
  entire_site_selected: boolean
  should_register_location: boolean
  location_type: 'Point' | 'Polygon'
  location_title: string
  coordinates: Array<number[]>
  preview_blank_polygon: boolean
  cover_image_url: string
  species_required: boolean
  is_multi_species: boolean
  species_count_required: boolean
  species_modal_message: string
  species_modal_unit: string
  species: string[]
  has_sample_trees: boolean
  tree_details_required: boolean
  tree_details: SampleTree[]
  form_details: MainForm[]
  meta_data: string
  additional_data: FormElement[]
  form_data: FormElement[]
  plantedSpecies: PlantedSpecies[]
  optionalLocation?: boolean
}

export interface QuaeBody {
  type: string
  priority: number
  nextStatus: INTERVENTION_STATUS
  p1Id: string
  p2Id: string
  p3Id?: string
}

export interface SampleTree {
  project_id?: string
  site_id?: string
  tree_id: string
  species_guid: string
  intervention_id: string
  sloc_id: string
  count: number
  latitude: number
  longitude: number
  device_latitude: number
  device_longitude: number
  location_accuracy: string
  image_url: string
  cdn_image_url: string
  specie_name: string
  local_name: string
  specie_diameter: number
  specie_height: number
  tag_id: string
  plantation_date: number
  status_complete: boolean
  location_id: string
  tree_type: 'sample' | 'single'
  parent_id: string
  additional_details: string
  app_meta_data: string
  hid: string,
  history: History[],
  status: INTERVENTION_STATUS
  remeasurement_dates: RemeasurementDate
  remeasurement_requires: boolean,
  is_alive: boolean,
  fix_required: FIX_REQUIRED
  image_data: {
    latitude: number
    longitude: number
    imageUrl: string
    cdnImageUrl: string
    currentloclat: number
    currentloclong: number
    isImageUploaded: boolean
    coordinateID: string
  },
}

export interface PlantedSpecies {
  id?: string,
  guid: string,
  scientificName: string,
  aliases: string,
  count: number,
  image: string
}

export interface AdditionalDetail {
  key: string
  value: string
  access_type: string
}

export interface SampleTreeSlice {
  tree_id: string
  sample_tree_count: number
  boundary: Array<number[]>
  coordinates: Array<number[]>
  // How `coordinates` was taken, set with it on the location screen and read
  // when the tree is saved. Absent for a single tree, whose record lives on
  // the intervention instead.
  location_fix?: LocationProvenance | null
  image_url: string
  current_species: PlantedSpecies,
  form_id: string
}



export interface UserInterface {
  country: string
  created: string
  displayName: string
  email: string
  firstName: string
  id: string
  image: null | string
  isPrivate: boolean
  lastName: string
  locale: null | string
  name: null | string
  slug: string
  type: string
  v3Approved: boolean
  showPlotFeature: boolean
}

export interface InterventionLocation {
  type: string
  coordinates: string
}

export interface RemeasurementDate {
  sampleTreeId: string
  created: number
  lastMeasurement: number
  remeasureBy: number
  nextMeasurement: number
}

export interface History {
  history_id: string
  eventName: string
  eventDate: number
  imageUrl: string
  cdnImageUrl: string
  diameter: number
  height: number
  additionalDetails: any
  appMetadata: string
  status: string
  statusReason: string
  dataStatus: HISTORY_STATUS
  parentId: string
  samplePlantLocationIndex: number
  lastScreen: string
}

export interface InterventionData {
  form_id: string,
  intervention_id: string
  intervention_key: INTERVENTION_TYPE
  intervention_title: string
  intervention_date: number
  intervention_end_date: number
  project_id: string
  project_name: string
  site_name: string
  location_type: string
  location: InterventionLocation
  image: string
  image_data: [],
  has_species: boolean
  planted_species: PlantedSpecies[]
  has_sample_trees: boolean
  sample_trees: SampleTree[]
  is_complete: boolean
  site_id: string
  intervention_type: INTERVENTION_TYPE
  form_data: FormElement[]
  additional_data: FormElement[]
  meta_data: string
  last_updated_at?: number
  is_planned: boolean,
  status: INTERVENTION_STATUS,
  hid: string,
  coords: {
    type: 'Point',
    coordinates: number[]
  },
  entire_site: boolean
  active?: boolean
  last_screen: LAST_SCREEN
  location_id: string
  locate_tree: string
  remeasurement_required: boolean
  next_measurement_date: number
  fix_required: FIX_REQUIRED
  fix_reason?: string
  is_legacy?: boolean
  last_edited?: number
}

export interface LogDetails {
  logType: LOG_TYPES,
  message: string,
  referenceId?: string,
  logLevel: LOG_LEVELS,
  statusCode: string,
  logStack?: string
  timestamp?: number
  id?: string
}


export interface PlantTimeLine {
  status: PLOT_PLANT_STATUS
  length: number
  width: number
  date: number
  length_unit: string
  width_unit: string
  image: string
  timeline_id: string
  sync_status: 'NOT_SYNCED' | 'SYNCED'
}


export interface PlotGroups {
  name: string,
  group_id: string,
  date_created: number
  details_updated_at: number
  plots: MonitoringPlot[]
  /** Project the group lives under. Empty on groups created before v29. */
  project_id: string
  project_name: string
  /** SYNCED | NOT_SYNCED (members drifted offline) | LOCAL_ONLY (pre-v29) */
  sync_status: 'SYNCED' | 'NOT_SYNCED' | 'LOCAL_ONLY'
}

export interface MonitoringPlot {
  /** "NO" when the plot can upload; anything else quarantines it until edited. */
  fix_required: FIX_REQUIRED
  /** Why it is stuck, in words the user can act on. Empty when nothing is wrong. */
  fix_reason: string
  plot_id: string
  complexity: PLOT_COMPLEXITY
  shape: PLOT_SHAPE
  type: PLOT_TYPE
  radius: number
  length: number
  width: number
  name: string
  project_id: string
  project_name: string
  location: InterventionLocation
  coords: {
    type: 'Point',
    coordinates: number[]
  },
  is_complete: boolean
  additional_data: string
  meta_data: string
  status: 'NOT_SYNCED' | "SYNCED"
  hid: string
  lastScreen: string
  plot_plants: PlantedPlotSpecies[]
  plot_created_at: number,
  plot_updated_at: number,
  local_image: string,
  cdn_image: string,
  plot_group?: any,
  observations: PlotObservation[]
}

export interface ValidationResult {
  hasError: boolean,
  errorMessage: string, key: string
}

export interface PlantedPlotSpecies {
  plot_plant_id: string
  tag: string
  guid: string
  scientificName: string
  aliases: string
  count: number
  image: string
  timeline: PlantTimeLine[]
  planting_date: number
  is_alive: boolean
  type: PLOT_PLANT
  details_updated_at: number
  latitude: number
  longitude: number
  server_tree_id: string
}




export interface PlotObservation {
  obs_id: string
  type: OBSERVATION_TYPE
  obs_date: number
  value: number
  unit: string
  sync_status?: string
}