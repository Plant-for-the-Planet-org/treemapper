const baseUrl = process.env.EXPO_PUBLIC_API_ENDPOINT
const mobileBaseUrl = process.env.EXPO_PUBLIC_API_ENDPOINT_MOBILE


export const postUrlApi = {
  updateSpecies: `${baseUrl}/treemapper/species`,
  addUserSpecies: `${baseUrl}/treemapper/species`,
  deleteAccount: `${baseUrl}/app/profile`,
};

export const getUrlApi = {
  getBaseUrl: `${baseUrl}`,
  userSpecies: `${baseUrl}/treemapper/species`,
  getAreaName: `https://api.mapbox.com/geocoding/v5/mapbox.places`,
  getAllSpeciesAchieve: `${baseUrl}/treemapper/scientificSpeciesArchive`,
};



export const postUrlNewApi = {
  uploadMobileIntervention: `${mobileBaseUrl}/mobile/project`,
  recordPlannedIntervention: `${mobileBaseUrl}/mobile/project`,
  createNewProject: `${mobileBaseUrl}/mobile/project`,
  // Site creation now uses the same project-scoped sites API as web:
  // POST /projects/:projectId/sites
  createSite: `${mobileBaseUrl}/projects`,
  uploadImageData: `${mobileBaseUrl}/mobile/image`,
  awsSignedUrl: `${mobileBaseUrl}/mobile/signedurl`,
  interventionImage: `${mobileBaseUrl}/mobile/intervention/image`,
  remeasurement: `${mobileBaseUrl}/mobile/intervention`,
  deleteIntervention: `${mobileBaseUrl}/mobile/delete/intervention`,
  acceptEmailInvite: `${mobileBaseUrl}/mobile/invites/accept`,
  acceptBulkInvite: `${mobileBaseUrl}/mobile/invites/accept/link`,
  registerDevice: `${mobileBaseUrl}/users/devices`,
  submitFeedback: `${mobileBaseUrl}/mobile/feedback`,
  monitoringPlot: `${mobileBaseUrl}/monitoring-plots/projects`,
  plotGroup: `${mobileBaseUrl}/monitoring-plots/projects`,
  // Same project-scoped forms API the web dashboard writes to. Used to push a
  // form built offline with the retired Additional Data builder into a project.
  createProjectForm: `${mobileBaseUrl}/projects`,
  // POST /patrols/projects/:projectUid/upload
  patrols: `${mobileBaseUrl}/patrols/projects`,
  // One-click join of the project that owns the user's email domain.
  joinProjectByDomain: `${mobileBaseUrl}/domain-join/join`,
};

export const getUrlMobileApi = {
  
  getMobileHealth: `${mobileBaseUrl}/health`,
  getUserDetails: `${mobileBaseUrl}/mobile/user/profile`,
  getAllMobileProjects: `${mobileBaseUrl}/mobile/user/projects`,
  getMyProjectIds: `${mobileBaseUrl}/mobile/user/project-ids`,
  getPersonalProject: `${mobileBaseUrl}/mobile/user/personal-project`,
  getProjectSpecies: `${mobileBaseUrl}/mobile/species`,
  getMobileInterventions: `${mobileBaseUrl}/mobile/project/interventions`,
  getMobileEmailInviteStatus: `${mobileBaseUrl}/mobile/invites`,
  getMobileaLinkInviteStatus: `${mobileBaseUrl}/mobile/invites`,
  getNotifications: `${mobileBaseUrl}/mobile/notifications`,
  getUnreadNotificationCount: `${mobileBaseUrl}/mobile/notifications/unread-count`,
  // When the trees this person can measure are due.
  getDueTrees: `${mobileBaseUrl}/mobile/remeasurement/due`,
  getSingleIntervention: `${mobileBaseUrl}/mobile/intervention`,
  // Project-scoped forms built on the web app. Same /projects API as sites.
  getProjectForms: `${mobileBaseUrl}/projects`,
  // Shared with the web dashboard, so not under /mobile.
  getDomainJoinMatch: `${mobileBaseUrl}/domain-join/match`,
};


