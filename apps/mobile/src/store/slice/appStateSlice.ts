import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { IScientificSpecies } from 'src/types/interface/app.interface'
import { AnalyticsConsent, AppInitialState } from 'src/types/interface/slice.interface'
import { AppMode } from 'src/types/type/app.type'
import { ProjectToFetch } from 'src/utils/helpers/interventionHelper/recordDownload'
import { defaultRatingState, localDayKey } from 'src/utils/helpers/appHelper/appRating'

const initialState: AppInitialState = {
  isLoggedIn: false,
  accessToken: '',
  idToken: '',
  refreshToken: '',
  expiringAt: 0,
  speciesSync: false,
  speciesLocalURL: '',
  serverInterventionAdded: false,
  lastServerInterventionpage: '',
  intervention_updated: 0,
  userSpecies: false,
  lastSyncDate: 0,
  dataMigrated: false,
  updateAppCount: 10,
  imageSize: 0,
  refetchProject: '',
  userProjectSpecies: [],
  seenTours: {},
  analyticsConsent: 'unset',
  rating: { ...defaultRatingState },
  appModeOverride: null,
  showSiteGrid: true,
}

const appStateSlice = createSlice({
  name: 'appSlice',
  initialState,
  reducers: {
    updateUserLogin(state, action: PayloadAction<boolean>) {
      state.isLoggedIn = action.payload
    },
    updateUserToken(
      state,
      action: PayloadAction<{
        idToken: string
        accessToken: string
        expiringAt: number
        refreshToken: string
      }>,
    ) {
      state.accessToken = action.payload.accessToken
      state.expiringAt = action.payload.expiringAt
      // The refresh token and id token stay in the Auth0 SDK's native secure
      // store (Keychain / Keystore). Nothing here reads them, and this slice is
      // persisted to AsyncStorage, which is plain text on the device and is
      // included in Android backups. A refresh token there is a long-lived
      // login anyone with the file can use.
      state.idToken = ''
      state.refreshToken = ''
    },
    updateSpeciesSyncStatus(state, action: PayloadAction<boolean>) {
      state.speciesSync = action.payload
    },
    updateServerIntervention(state, action: PayloadAction<boolean>) {
      state.serverInterventionAdded = action.payload
    },
    updateLastServerIntervention(state, action: PayloadAction<string>) {
      state.lastServerInterventionpage = action.payload
    },
    updateNewIntervention(state) {
      state.intervention_updated = Date.now()
    },
    updateUserSpeciesadded(state, action: PayloadAction<boolean>) {
      state.userSpecies = action.payload
    },
    updateUserPojectSpecies(state, action: PayloadAction<IScientificSpecies[]>) {
      state.userProjectSpecies = action.payload
    },
    updateLastSyncData(state, action: PayloadAction<number>) {
      state.lastSyncDate = action.payload
    },
    updateSpeciesDownloaded(state, action: PayloadAction<string>) {
      state.speciesLocalURL = action.payload
    },
    updateDataMigrated(state, action: PayloadAction<boolean>) {
      state.dataMigrated = action.payload
    },
    updateRefetchProject(state) {
      state.refetchProject = String(new Date())
    },
    updateKnownProjectIds(state, action: PayloadAction<string[]>) {
      state.knownProjectIds = action.payload
    },
    updateProjectsToFetch(state, action: PayloadAction<ProjectToFetch[]>) {
      state.projectsToFetch = action.payload
    },
    // Its next page, or null once all its records are here.
    updateProjectProgress(state, action: PayloadAction<{ id: string; next: number | null }>) {
      const { id, next } = action.payload
      state.projectsToFetch = (state.projectsToFetch ?? [])
        .filter((project) => project.id !== id || next !== null)
        .map((project) => (project.id === id ? { id, page: next ?? project.page } : project))
    },
    updateUnfinishedScan(state, action: PayloadAction<string[]>) {
      state.unfinishedScan = action.payload
    },
    setUpdateAppCount(state) {
      if (state.updateAppCount > 0) {
        state.updateAppCount -= 1
      } else {
        state.updateAppCount = 10
      }
    },
    updateImageSize(state, action: PayloadAction<number>) {
      state.imageSize = state.imageSize + action.payload
    },
    clearImageSize(state) {
      state.imageSize = 0
    },
    // Tours are a device-level "has this hardware seen it" concept, not an
    // account one, so they survive logoutAppUser below like speciesSync does.
    // `seenTours` may be missing on phones whose saved state predates it (see
    // InterventionFormView), so build it rather than index into it.
    markTourSeen(state, action: PayloadAction<string>) {
      state.seenTours = { ...(state.seenTours ?? {}), [action.payload]: true }
    },
    // Consent is a device-level choice made before sign-in, so like seenTours
    // it survives logoutAppUser. The sidebar lets anyone change it.
    setAnalyticsConsent(state, action: PayloadAction<AnalyticsConsent>) {
      state.analyticsConsent = action.payload
    },
    // Records a "happy moment": a finished save. AppRatingGate watches this
    // count and asks for a review right after it rises, if one is due.
    registerRatingEvent(state) {
      // Older installs rehydrate without `rating`, or without the newer
      // fields; heal it in place.
      state.rating = { ...defaultRatingState, ...state.rating }
      state.rating.eventCount += 1
    },
    // The app was opened (cold start or back to the foreground). Counts each
    // calendar day once. `now` comes in so the reducer stays pure.
    markRatingActiveDay(state, action: PayloadAction<number>) {
      const now = action.payload
      state.rating = { ...defaultRatingState, ...state.rating }
      if (state.rating.firstSeenAt === 0) state.rating.firstSeenAt = now
      const day = localDayKey(now)
      if (state.rating.lastActiveDay !== day) {
        state.rating.lastActiveDay = day
        state.rating.activeDays += 1
      }
    },
    // The review card was requested; stamp the time so we do not ask too soon.
    markRatingAsked(state, action: PayloadAction<number>) {
      state.rating = { ...defaultRatingState, ...state.rating }
      state.rating.lastAskedAt = action.payload
    },
    // null hands the choice back to the project default.
    setAppModeOverride(state, action: PayloadAction<AppMode | null>) {
      state.appModeOverride = action.payload
    },
    setShowSiteGrid(state, action: PayloadAction<boolean>) {
      state.showSiteGrid = action.payload
    },
    logoutAppUser(state) {
      return { ...initialState, speciesSync: true, speciesLocalURL: state.speciesLocalURL, lastServerInterventionpage: '', seenTours: state.seenTours, analyticsConsent: state.analyticsConsent, rating: state.rating, appModeOverride: state.appModeOverride ?? null, showSiteGrid: state.showSiteGrid !== false }
    },
  },
})

export const { clearImageSize, updateImageSize, setUpdateAppCount, updateDataMigrated, updateSpeciesDownloaded, updateUserLogin, updateUserToken, updateSpeciesSyncStatus, updateServerIntervention, updateLastServerIntervention, logoutAppUser, updateUserSpeciesadded, updateNewIntervention, updateLastSyncData, updateRefetchProject, updateKnownProjectIds, updateProjectsToFetch, updateProjectProgress, updateUnfinishedScan, updateUserPojectSpecies, markTourSeen, setAnalyticsConsent, registerRatingEvent, markRatingActiveDay, markRatingAsked, setAppModeOverride, setShowSiteGrid } = appStateSlice.actions

export default appStateSlice.reducer
