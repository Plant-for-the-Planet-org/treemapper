import { getUrlApi, postUrlApi, patchUrlApi, deleteUrlApi, putUrlApi } from './api.url'
import {
  fetchDeleteCall,
  fetchGetCall,
  fetchPatchCall,
  fetchPostCall,
  fetchPutCall,
} from './customFetch'


//app
export const healthCheck = async () => {
  const uri = `${getUrlApi.health}`
  const result = await fetchGetCall(uri)
  return result
}


//user
export const getMyDetails = async (token: string) => {
  const uri = `${getUrlApi.me}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const startOnboarding = async (token: string, params: any) => {
  const uri = `${postUrlApi.onboarding}`
  const result = await fetchPostCall(uri, params, token)
  return result
}

export const generatePreSignUrl = async (token: string, params: any) => {
  const uri = `${postUrlApi.preSignUrl}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const updateUserDetails = async (token: string, params: any) => {
  const uri = `${getUrlApi.me}`
  const result = await fetchPatchCall(uri, params, token)
  return result
}


export const updateUserAvatar = async (token: string, params: any) => {
  const uri = `${putUrlApi.avatarUpdate}`;
  const result = await fetchPutCall(uri, params, token);
  return result;
};




export const getAllMyOrg = async (token: string) => {
  const uri = `${getUrlApi.getMyOrgs}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const createNewOrg = async (token: string, params: any) => {
  const uri = `${postUrlApi.createNewOrg}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const selectOrg = async (token: string, params: any) => {
  const uri = `${postUrlApi.selectOrg}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const setPrimaryWorkspace = async (token: string, params: { workspaceUid: string }) => {
  const uri = `${postUrlApi.setPrimaryWorkspace}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

//migrate

export const checkForMigration = async (token: string) => {
  const uri = `${getUrlApi.checkMigration}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const checkMigrationStatusBackend = async (token: string) => {
  const uri = `${getUrlApi.migrationStatus}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const startMigrationBackend = async (token: string, params: any) => {
  const uri = `${postUrlApi.startMigration}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
}



//Project
export const createNewProject = async (token: string, params: any) => {
  const uri = `${postUrlApi.createProject}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const createNewPersonalProject = async (token: string, params: any,) => {
  const uri = `${postUrlApi.createPersonalProject}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};


export const exportAllData = async (token: string, params: any, prid) => {
  const uri = `${postUrlApi.exportData}/${prid}/export`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const getTeamMemebers = async (token: string, id: string) => {
  const uri = `${getUrlApi.teamMembers}/${id}/allmembers`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getProjectTeamActivity = async (token: string, id: string, limit = 20) => {
  const uri = `${getUrlApi.teamMembers}/${id}/team-activity?limit=${limit}`
  const result = await fetchGetCall(uri, token)
  return result
}


export const getMyProjects = async (token: string) => {
  const uri = `${getUrlApi.projects}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getMyProjectMember = async (token: string,projectId: string) => {
  const uri = `${getUrlApi.projectMemebers}/projectId`
  const result = await fetchGetCall(uri, token)
  return result
}


export const getMyWorkspaceProjects = async (token: string) => {
  const uri = `${getUrlApi.workspce}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getMyAdminWorkspaces = async (token: string) => {
  const uri = `${getUrlApi.getMyAdminWorkspaces}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getSingleProjectDetails = async (token: string, prid: string) => {
  const uri = `${getUrlApi.singleproject}/${prid}`
  const result = await fetchGetCall(uri, token)
  return result
}

//inivte
export const acceptProjectInvite = async (token: string, params: any) => {
  const uri = `${postUrlApi.acceptInvite}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const acceptLinkProjectInvite = async (token: string, params: any) => {
  const uri = `${postUrlApi.acceptlinkInvite}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const declineProjectInvite = async (token: string, params: any) => {
  const uri = `${postUrlApi.declineInvite}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const expireInvite = async (token: string, params: any, pid: string) => {
  const uri = `${postUrlApi.expireInvite}/${pid}/invites/expire`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const getAllProjectInviteLink = async (token: string, id: string) => {
  const uri = `${getUrlApi.getAllInviteLinks}/${id}/links`;
  const result = await fetchGetCall(uri, token);
  return result;
};




//species
export const getSciencetificSpecies = async (token: string, search: string) => {
  const uri = `${getUrlApi.searchSpeciesSci}?name=${search}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getProjectSpecies = async (token: string, prjId: string) => {
  const uri = `${getUrlApi.projectSpecies}/${prjId}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const createNewProjectSpecies = async (token: string, params: any, prjId: string) => {
  const uri = `${postUrlApi.createProjectSpecies}/${prjId}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const requestNewSpecies = async (token: string, params: any, prjId: string) => {
  const uri = `${postUrlApi.requestNewSpecies}/${prjId}`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const assignUnknownSpecies = async (token: string, params: any, prjId: string) => {
  const uri = `${postUrlApi.assignUnknownSpecies}/${prjId}/assign-unknown`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const getProjectSpeciesRequests = async (
  token: string,
  projectUid: string,
  query?: { limit?: number; page?: number; status?: string; search?: string }
) => {
  const queryParams = new URLSearchParams();
  if (query?.limit) queryParams.append('limit', query.limit.toString());
  if (query?.page) queryParams.append('page', query.page.toString());
  if (query?.status) queryParams.append('status', query.status);
  if (query?.search) queryParams.append('search', query.search);
  const queryString = queryParams.toString();
  const uri = queryString
    ? `${getUrlApi.getProjectSpeciesRequests}/${projectUid}/queue?${queryString}`
    : `${getUrlApi.getProjectSpeciesRequests}/${projectUid}/queue`;
  return fetchGetCall(uri, token);
};

export const getWorkspaceSpeciesRequests = async (
  token: string,
  workspaceUid: string,
  query?: { limit?: number; page?: number; status?: string; search?: string }
) => {
  const queryParams = new URLSearchParams();
  if (query?.limit) queryParams.append('limit', query.limit.toString());
  if (query?.page) queryParams.append('page', query.page.toString());
  if (query?.status) queryParams.append('status', query.status);
  if (query?.search) queryParams.append('search', query.search);
  const queryString = queryParams.toString();
  const uri = queryString
    ? `${getUrlApi.getWorkspaceSpeciesRequests}/${workspaceUid}/queue?${queryString}`
    : `${getUrlApi.getWorkspaceSpeciesRequests}/${workspaceUid}/queue`;
  return fetchGetCall(uri, token);
};

export const reviewSpeciesRequest = async (
  token: string,
  projectUid: string,
  requestUid: string,
  dto: {
    decision: 'approved' | 'rejected';
    scientificName?: string;
    commonName?: string;
    description?: string;
    gbifId?: string;
    adminNotes?: string;
    rejectionReason?: string;
  }
) => {
  const uri = `${postUrlApi.reviewSpeciesRequest}/${projectUid}/${requestUid}/review`;
  const result = await fetchPostCall(uri, dto, token);
  return result;
};



//sites

export const getUserProjectSites = async (token: string, id: string) => {
  const uri = `${getUrlApi.getProjectSites}/${id}/sites`
  const result = await fetchGetCall(uri, token)
  return result
}

//devices

export const getProjectDevices = async (token: string, projectId: string) => {
  const uri = `${getUrlApi.projectDevices}/${encodeURIComponent(projectId)}/devices`
  const result = await fetchGetCall(uri, token)
  return result
}

export const notifyProjectDevices = async (token: string, projectId: string, params: any) => {
  const uri = `${postUrlApi.notifyProjectDevices}/${encodeURIComponent(projectId)}/devices/notify`
  const result = await fetchPostCall(uri, params, token)
  return result
}

// Activates or deactivates a single device. A deactivated device stays listed
// but stops receiving notifications.
//
// Both ids are server-generated today, so escaping them changes nothing; it is
// here so that stays true if either ever comes from somewhere less trusted.
export const updateProjectDeviceState = async (
  token: string,
  projectId: string,
  deviceUid: string,
  params: { isActive: boolean },
) => {
  const uri = `${patchUrlApi.projectDeviceState}/${encodeURIComponent(projectId)}/devices/${encodeURIComponent(deviceUid)}`
  const result = await fetchPatchCall(uri, params, token)
  return result
}

// Removes a device from the project's fleet. Soft delete on the server: if the
// app is still installed, the next app open registers it again.
export const deleteProjectDevice = async (
  token: string,
  projectId: string,
  deviceUid: string,
) => {
  const uri = `${deleteUrlApi.projectDevice}/${encodeURIComponent(projectId)}/devices/${encodeURIComponent(deviceUid)}`
  const result = await fetchDeleteCall(uri, token)
  return result
}

export const getProjectAnalytics = async (token: string, id: string, pageSize?: number) => {
  const uri = `${getUrlApi.getProjectAnalytics}/${id}/leaderboard${pageSize ? `?pageSize=${pageSize}` : ''}`
  const result = await fetchGetCall(uri, token)
  return result
}


export const createNewDashboardSite = async (token: string, params: any, prjId: string) => {
  const uri = `${postUrlApi.createNewDashboardSite}/${prjId}/sites`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const updateDashboardSite = async (token: string, params: any, prjId: string, site) => {
  const uri = `${putUrlApi.updateSiteData}/${prjId}/sites/${site}`;
  const result = await fetchPutCall(uri, params, token);
  return result;
};

// Manually (re)sync a site to the TTC backend (Plant-for-the-Planet app).
// Used when the automatic sync at create time failed.
export const syncSiteToTtc = async (token: string, prjId: string, siteUid: string) => {
  const uri = `${postUrlApi.syncSiteToTtc}/${prjId}/sites/${siteUid}/sync-ttc`;
  const result = await fetchPostCall(uri, {}, token);
  return result;
};


// Turn a site's grid on (the server builds it from the outline) or off.
// Sending enabled: true again rebuilds it. Owner or admin.
export const setSiteGrid = async (token: string, prjId: string, siteUid: string, enabled: boolean) => {
  const uri = `${putUrlApi.updateSiteData}/${prjId}/sites/${siteUid}/grid`;
  const result = await fetchPutCall(uri, { enabled }, token);
  return result;
};

//intervention



export const createNewIntervention = async (token: string, params: any, prjId: string) => {
  const uri = `${postUrlApi.createNewIntervention}/${prjId}/web`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const createPlannedIntervention = async (token: string, params: any, prjId: string) => {
  const uri = `${postUrlApi.createNewIntervention}/${prjId}/web/plan`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const createBulkSingleTreePlan = async (token: string, params: any, prjId: string) => {
  const uri = `${postUrlApi.createNewIntervention}/${prjId}/web/plan/bulk-single`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const getSiteInterventionsMap = async (token: string, projectId: string, siteUid: string) => {
  const uri = `${getUrlApi.getSiteInterventionsMap}/${projectId}/sites/${siteUid}/map`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getProjectIntervention = async (token: string, id: string, queryParams: any) => {
  let uri = `${getUrlApi.getProjectIntervnetion}/${id}`

  // Convert queryParams object to query string
  if (queryParams && Object.keys(queryParams).length > 0) {
    const searchParams = new URLSearchParams(queryParams);
    uri += `?${searchParams.toString()}`;
  }

  const result = await fetchGetCall(uri, token)
  return result
}

// Everyone who has recorded an intervention in the project, for the
// "Recorded by" filter. Owner/admin only on the server.
export const getProjectRecorders = async (token: string, id: string) => {
  const uri = `${getUrlApi.getProjectIntervnetion}/${id}/recorders`
  const result = await fetchGetCall(uri, token)
  return result
}


export const createBulkIntervention = async (token: string, params: any, prjId: string) => {
  const uri = `${postUrlApi.createNewIntervention}/${prjId}/bulk`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const createCustomBulkIntervention = async (token: string, params: any, prjId: string) => {
  const uri = `${postUrlApi.createNewIntervention}/${prjId}/custom-bulk`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};



export const updateInterventionSpecies = async (token: string, params: any, project, intervention, species) => {
  const uri = `${putUrlApi.speicesDataUpdate}/${intervention}/${project}/${species}`
  const result = await fetchPutCall(uri, params, token)
  return result
}

export const bulkUpdateInterventionSpecies = async (
  token: string,
  projectId: string,
  payload: {
    interventionUids: string[];
    sourceIsUnknown: boolean;
    sourceScientificSpeciesId?: number;
    sourceScientificSpeciesUid?: string;
    sourceSpeciesName?: string;
    targetScientificSpeciesId?: number;
    targetScientificSpeciesUid?: string;
    targetIsUnknown?: boolean;
    targetSpeciesName?: string;
    targetCommonName?: string;
    targetSpeciesCount?: number;
  },
) => {
  const uri = `${putUrlApi.bulkUpdateSpecies}/${projectId}/species/bulk`
  const result = await fetchPutCall(uri, payload, token)
  return result
}

export const bulkUpdateInterventionStartDate = async (
  token: string,
  projectId: string,
  payload: {
    interventionUids: string[];
    interventionStartDate: string;
  },
) => {
  const uri = `${putUrlApi.bulkUpdateSpecies}/${projectId}/start-date/bulk`
  const result = await fetchPutCall(uri, payload, token)
  return result
}

// Argument order matches the one caller (OwnershipTransferModal). The URL had a
// stray `}` and the two ids swapped, so this request never reached the route.
export const ownerrhsipTranferCall = async (token: string, params: any, interventionUid: string, projectUid: string) => {
  const uri = `${putUrlApi.ownershipTransfer}/${interventionUid}/${projectUid}/owner`
  const result = await fetchPutCall(uri, params, token)
  return result
}


//notification

export const getMyNotification = async (token: string, page: number, limit: number) => {
  const uri = `${getUrlApi.getMyNotification}?page=${page}&limit=${limit}`
  const result = await fetchGetCall(uri, token)
  return result
}


export const markNotificationRead = async (token: string) => {
  const uri = `${patchUrlApi.markAllRead}`;
  const result = await fetchPatchCall(uri, {}, token);
  return result;
};

export const markSingleNotificationRead = async (token: string, id: number) => {
  const uri = `${patchUrlApi.markRead}/${id}/read`;
  const result = await fetchPatchCall(uri, {}, token);
  return result;
};



export const updateProjectSettings = async (token: string, params, prid) => {
  const uri = `${patchUrlApi.updateProjectSettings}/${prid}`;
  const result = await fetchPatchCall(uri, params, token);
  return result;
};

export const getProjectApiKey = async (token: string, prid: string) => {
  const uri = `${getUrlApi.projectApiKey}/${prid}/api-key`;
  const result = await fetchGetCall(uri, token);
  return result;
};

export const generateProjectApiKey = async (token: string, prid: string) => {
  const uri = `${postUrlApi.generateProjectApiKey}/${prid}/api-key`;
  const result = await fetchPostCall(uri, {}, token);
  return result;
};

export const revokeProjectApiKey = async (token: string, prid: string) => {
  const uri = `${deleteUrlApi.revokeProjectApiKey}/${prid}/api-key`;
  const result = await fetchDeleteCall(uri, token);
  return result;
};

// ---- Join by email domain ----------------------------------------------------
// A project's owners and admins list email domains; a superadmin approves each
// one; a new user whose email is on an approved domain is offered the project.

export const getProjectJoinDomains = async (token: string, prid: string) => {
  const uri = `${getUrlApi.projectJoinDomains}/${prid}/join-domains`;
  return await fetchGetCall(uri, token);
};

export const addProjectJoinDomain = async (token: string, prid: string, domain: string) => {
  const uri = `${postUrlApi.addProjectJoinDomain}/${prid}/join-domains`;
  return await fetchPostCall(uri, { domain }, token);
};

export const removeProjectJoinDomain = async (token: string, prid: string, domainUid: string) => {
  const uri = `${deleteUrlApi.removeProjectJoinDomain}/${prid}/join-domains/${domainUid}`;
  return await fetchDeleteCall(uri, token);
};

export const getDomainJoinMatch = async (token: string) => {
  return await fetchGetCall(getUrlApi.domainJoinMatch, token);
};

export const joinProjectByDomain = async (token: string, projectUid: string) => {
  return await fetchPostCall(postUrlApi.joinProjectByDomain, { projectUid, source: 'web' }, token);
};

export const getAdminJoinDomains = async (token: string, status: 'pending' | 'approved' | 'rejected' | 'all' = 'pending') => {
  const uri = `${getUrlApi.adminJoinDomains}?status=${status}`;
  return await fetchGetCall(uri, token);
};

export const reviewJoinDomain = async (token: string, domainUid: string, decision: 'approve' | 'reject', note?: string) => {
  const uri = `${patchUrlApi.reviewJoinDomain}/${domainUid}`;
  return await fetchPatchCall(uri, note ? { decision, note } : { decision }, token);
};




export const deleteIntervention = async (token: string, prjId: string, invId: string,) => {
  const uri = `${deleteUrlApi.deletePrjIntervention}/${prjId}/${invId}`;
  const result = await fetchDeleteCall(uri, token);
  return result;
};



export const getProjectMapData = async (token: string, pid: string) => {
  const uri = `${getUrlApi.getProjectMapData}/${pid}/map`
  const result = await fetchGetCall(uri, token)
  return result
}



export const getAllMapInterevntions = async (token: string, pid: string) => {
  const uri = `${getUrlApi.getProjectMap}/${pid}/map/all`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getProjectSitesMap = async (token: string, pid: string) => {
  const uri = `${getUrlApi.getProjectSitesMap}/${pid}/sites/map`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getAllTreeInterevntions = async (token: string, pid: string) => {
  const uri = `${getUrlApi.getDashboardKpis}/${pid}/map/tree`
  const result = await fetchGetCall(uri, token)
  return result
}



export const getDashboardKpis = async (token: string, pid: string) => {
  const uri = `${getUrlApi.getDashboardKpis}/${pid}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getOverviewGraph = async (token: string, pid: string, interval: string) => {
  const uri = `${getUrlApi.getOverviewGraph}/${pid}?interval=${interval}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getDashboardRecentAddition = async (token: string, pid: string, page: number, limit: number) => {
  const uri = `${getUrlApi.getDashboardRecentAddition}/${pid}?page=${page}&limit=${limit}`
  const result = await fetchGetCall(uri, token)
  return result
}




export const getInviteStatus = async (token: string, uuid: string) => {
  const uri = `${getUrlApi.inviteStatus}/${uuid}/status`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getLinkInviteStatus = async (token: string, uuid: string) => {
  const uri = `${getUrlApi.inviteStatus}/${uuid}/status/link`
  const result = await fetchGetCall(uri, token)
  return result
}




export const createProjectInvite = async (token: string, project_id: string, params: any) => {
  const uri = `${postUrlApi.createProjectinvite}/${project_id}/invites`
  const result = await fetchPostCall(uri, params, token);
  return result;
};


export const createProjectInviteLink = async (token: string, project_id: string, params: any) => {
  const uri = `${postUrlApi.createProjectinvite}/${project_id}/invites/link`
  const result = await fetchPostCall(uri, params, token);
  return result;
};



export const updateUserMigrate = async (token: string, params: any) => {
  const uri = `${patchUrlApi.userMigrated}`;
  const result = await fetchPutCall(uri, params, token);
  return result;
};


export const removeProjectMember = async (token: string, projectGuiD: string, memberGuid: string) => {
  const uri = `${deleteUrlApi.removeUser}/${projectGuiD}/members/${memberGuid}`;
  const result = await fetchDeleteCall(uri, token);
  return result;
};


export const deleteProject = async (token: string, projectGuiD:string) => {
  const uri = `${deleteUrlApi.deleteProject}/${projectGuiD}`;
  const result = await fetchDeleteCall(uri, token);
  return result;
};

export const getProjectImages = async (token: string, projectUid: string) => {
  const uri = `${getUrlApi.getProjectImages}/${projectUid}/images`;
  const result = await fetchGetCall(uri, token);
  return result;
};

export const addProjectImage = async (token: string, projectUid: string, params: { filename: string; originalName?: string; mimeType?: string }) => {
  const uri = `${postUrlApi.addProjectImage}/${projectUid}/images`;
  const result = await fetchPostCall(uri, params, token);
  return result;
};

export const deleteProjectImage = async (token: string, projectUid: string, imageUid: string) => {
  const uri = `${deleteUrlApi.deleteProjectImage}/${projectUid}/images/${imageUid}`;
  const result = await fetchDeleteCall(uri, token);
  return result;
};



export const updateUserRole = async (token: string, prjId: string, memberId: string, params: any) => {
  const uri = `${patchUrlApi.updateMemeberRole}/${prjId}/members/${memberId}/role`;
  const result = await fetchPatchCall(uri, params, token);
  return result;
};

export const updateMemberExtraPermissions = async (token: string, prjId: string, memberId: string, extraPermissions: string[]) => {
  const uri = `${patchUrlApi.updateMemeberRole}/${prjId}/members/${memberId}/extra-permissions`;
  const result = await fetchPatchCall(uri, { extraPermissions }, token);
  return result;
};


export const updateProjectSpecies = async (token: string, params: any, prjId: string, species: string) => {
  const uri = `${putUrlApi.updatePrjSpecies}/${prjId}/species/${species}`;
  const result = await fetchPutCall(uri, params, token);
  return result;
};



export const removePrjSpecies = async (token: string, projectGuiD: string, speciesId: string) => {
  const uri = `${deleteUrlApi.deletePrjSpecies}/${projectGuiD}/species/${speciesId}`;
  const result = await fetchDeleteCall(uri, token);
  return result;
};

export const removeInviteLink = async (token: string, projectGuiD: string, linkUid: string) => {
  const uri = `${patchUrlApi.deleteLink}/${projectGuiD}/invites/${linkUid}/link`;
  const result = await fetchPatchCall(uri, {}, token);
  return result;
};

export const updateSpciesFav = async (token: string, params: any, prjId: string, species) => {
  const uri = `${putUrlApi.updateFavSpecies}/${prjId}/species/${species}/fav`;
  const result = await fetchPutCall(uri, params, token);
  return result;
};

export const updateDisbaleSpecies = async (token: string, params: any, prjId: string, species) => {
  const uri = `${putUrlApi.updateFavSpecies}/${prjId}/species/${species}/disable`;
  const result = await fetchPutCall(uri, params, token);
  return result;
};

export const getallstieMembers = async (token: string, prjId: string, site: string) => {
  const uri = `${getUrlApi.getSiteMembers}/${prjId}/sites/${site}/members`;
  const result = await fetchGetCall(uri, token);
  return result;
};

export const getWorkspaceMembersApi = async (token: string, uid: string) => {
  const uri = `${getUrlApi.getWorkspaceMembers}/${uid}/members`;
  return await fetchGetCall(uri, token);
};

export const getWorkspace = async (token: string, uid: string) => {
  const uri = `${getUrlApi.getWorkspace}/${uid}`;
  const result = await fetchGetCall(uri, token);
  return result;
};

export const updateWorkspace = async (token: string, uid: string, data: object) => {
  const uri = `${patchUrlApi.updateWorkspace}/${uid}`;
  const result = await fetchPatchCall(uri, data, token);
  return result;
};

export const getWorkspaceAuditLogs = async (
  token: string,
  uid: string,
  params: {
    page?: number;
    limit?: number;
    action?: string;
    entityType?: string;
    startDate?: string;
    endDate?: string;
  } = {},
) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') query.set(k, String(v));
  });
  const qs = query.toString();
  const uri = `${getUrlApi.getWorkspaceAuditLogs}/${uid}${qs ? `?${qs}` : ''}`;
  return await fetchGetCall(uri, token);
};

// Full activity log of one project (owner/admin). Same params and response
// shape as getWorkspaceAuditLogs, plus oldValues/newValues per entry.
export const getProjectAuditLogs = async (
  token: string,
  projectUid: string,
  params: {
    page?: number;
    limit?: number;
    action?: string;
    entityType?: string;
    startDate?: string;
    endDate?: string;
  } = {},
) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') query.set(k, String(v));
  });
  const qs = query.toString();
  const uri = `${getUrlApi.teamMembers}/${projectUid}/audit-logs${qs ? `?${qs}` : ''}`;
  return await fetchGetCall(uri, token);
};

export const getWorkspaceSettings = async (token: string, uid: string) => {
  const uri = `${getUrlApi.getWorkspaceSettings}/${uid}/settings`;
  return await fetchGetCall(uri, token);
};

export const updateWorkspaceSettings = async (token: string, uid: string, data: object) => {
  const uri = `${patchUrlApi.updateWorkspaceSettings}/${uid}/settings`;
  return await fetchPatchCall(uri, data, token);
};

export const getWorkspaceProjectsApi = async (token: string, uid: string) => {
  const uri = `${getUrlApi.getWorkspaceProjects}/${uid}/projects`;
  return await fetchGetCall(uri, token);
};

export const getAllWorkspacesApi = async (token: string) => {
  const uri = `${getUrlApi.getAllWorkspaces}`;
  return await fetchGetCall(uri, token);
};

export const transferProjectApi = async (
  token: string,
  workspaceUid: string,
  projectUid: string,
  targetWorkspaceUid: string,
) => {
  const uri = `${patchUrlApi.transferProject}/${workspaceUid}/projects/${projectUid}/transfer`;
  return await fetchPatchCall(uri, { targetWorkspaceUid }, token);
};

export const updateProjectStatusApi = async (
  token: string,
  workspaceUid: string,
  projectUid: string,
  status: 'active' | 'in_review' | 'suspended' | 'disabled',
) => {
  const uri = `${patchUrlApi.updateProjectStatus}/${workspaceUid}/projects/${projectUid}/status`;
  return await fetchPatchCall(uri, { status }, token);
};

export const startImpersonationWork = async (token: string, person: string) => {
  const uri = `${putUrlApi.impersonateUser}/${encodeURIComponent(person)}`;
  const result = await fetchPutCall(uri, {}, token);
  return result;
};

export const editIntervention = async (token: string, param: any, ) => {
  const uri = `${putUrlApi.editIntervention}/${param.interventionUid}/${param.prjid}`;
  const result = await fetchPutCall(uri, param, token);
  return result;
};

/**
 * Comprehensive edit intervention
 * Handles: dates, description, geometry, species, image, site
 */
export const editInterventionComprehensive = async (
  token: string,
  interventionUid: string,
  projectId: string,
  editData: {
    interventionStartDate?: string;
    interventionEndDate?: string;
    description?: string;
    geometry?: any;
    species?: Array<{
      uid?: string;
      scientificSpeciesId?: number;
      isUnknown: boolean;
      speciesName?: string;
      commonName?: string;
      speciesCount: number;
      action: 'add' | 'update' | 'remove';
      reassignToSpeciesUid?: string;
    }>;
    image?: string | null;
    siteUid?: string | null;
  }
) => {
  const uri = `${putUrlApi.editIntervention}/${interventionUid}/${projectId}/edit`;
  const result = await fetchPutCall(uri, editData, token);
  return result;
};

/**
 * Pre-validate intervention edit without making changes
 * Returns validation errors for frontend preview
 */
export const preValidateInterventionEdit = async (
  token: string,
  interventionUid: string,
  projectId: string,
  editData: {
    interventionStartDate?: string;
    interventionEndDate?: string;
    description?: string;
    geometry?: any;
    species?: Array<{
      uid?: string;
      scientificSpeciesId?: number;
      isUnknown: boolean;
      speciesName?: string;
      commonName?: string;
      speciesCount: number;
      action: 'add' | 'update' | 'remove';
      reassignToSpeciesUid?: string;
    }>;
    image?: string | null;
    siteUid?: string | null;
  }
) => {
  const uri = `${putUrlApi.editIntervention}/${interventionUid}/${projectId}/edit/validate`;
  const result = await fetchPostCall(uri, editData, token);
  return result;
};

export const exitImpersonationWork = async (token: string) => {
  const uri = `${putUrlApi.impersonateUser}/exit`;
  const result = await fetchPutCall(uri, {}, token);
  return result;
};


export const grantSiteAccess = async (token: string, pid, siteId, memberId) => {
  const uri = `${postUrlApi.grantSiteAccess}/${pid}/sites/${siteId}/access/grant`;
  const result = await fetchPostCall(uri, { memberUid: memberId }, token);
  return result;
};


export const revokeiteAccess = async (token: string, pid, siteId, memberId) => {
  const uri = `${postUrlApi.revokeSiteAccess}/${pid}/sites/${siteId}/access/revoke`;
  const result = await fetchPostCall(uri, { memberUid: memberId }, token);
  return result;
};

// Approval Board APIs - New Backend Structure
export const getReviewQueue = async (
  token: string,
  projectId: string,
  query?: {
    limit?: number;
    page?: number;
    status?: string;
    search?: string;
    sortOrder?: 'asc' | 'desc';
    sortBy?: 'submittedAt' | 'updatedAt' | 'createdAt';
  }
) => {
  const queryParams = new URLSearchParams();
  if (query?.limit) queryParams.append('limit', query.limit.toString());
  if (query?.page) queryParams.append('page', query.page.toString());
  if (query?.status) queryParams.append('status', query.status);
  if (query?.search) queryParams.append('search', query.search);
  if (query?.sortOrder) queryParams.append('sortOrder', query.sortOrder);
  if (query?.sortBy) queryParams.append('sortBy', query.sortBy);

  const queryString = queryParams.toString();
  const uri = queryString
    ? `${getUrlApi.getReviewQueue}/${projectId}/queue?${queryString}`
    : `${getUrlApi.getReviewQueue}/${projectId}/queue`;
  const result = await fetchGetCall(uri, token);
  return result;
};

export const getInterventionReviewDetails = async (
  token: string,
  interventionUid: string
) => {
  const uri = `${getUrlApi.getInterventionReviewDetails}/${interventionUid}`;
  const result = await fetchGetCall(uri, token);
  return result;
};

export const getInterventionThreads = async (
  token: string,
  interventionUid: string,
  query?: {
    limit?: number;
    page?: number;
    status?: 'open' | 'resolved' | 'closed';
  }
) => {
  const queryParams = new URLSearchParams();
  if (query?.limit) queryParams.append('limit', query.limit.toString());
  if (query?.page) queryParams.append('page', query.page.toString());
  if (query?.status) queryParams.append('status', query.status);

  const queryString = queryParams.toString();
  const uri = queryString
    ? `${getUrlApi.getInterventionThreads}/${interventionUid}/threads?${queryString}`
    : `${getUrlApi.getInterventionThreads}/${interventionUid}/threads`;
  const result = await fetchGetCall(uri, token);
  return result;
};

export const getCurrentThread = async (
  token: string,
  interventionUid: string
) => {
  const uri = `${getUrlApi.getCurrentThread}/${interventionUid}/threads/current`;
  const result = await fetchGetCall(uri, token);
  return result;
};

export const getThreadComments = async (token: string, threadUid: string) => {
  const uri = `${getUrlApi.getThreadComments}/${threadUid}/comments`;
  const result = await fetchGetCall(uri, token);
  return result;
};

export const submitForReview = async (
  token: string,
  interventionUid: string,
  dto: { note?: string }
) => {
  const uri = `${postUrlApi.submitForReview}/${interventionUid}/submit`;
  const result = await fetchPostCall(uri, dto, token);
  return result;
};

export const resubmitForReview = async (
  token: string,
  interventionUid: string,
  dto: { note?: string }
) => {
  const uri = `${postUrlApi.resubmitForReview}/${interventionUid}/resubmit`;
  const result = await fetchPostCall(uri, dto, token);
  return result;
};

export const submitReviewDecision = async (
  token: string,
  projectId: string,
  interventionUid: string,
  dto: {
    decision: 'approved' | 'changes_requested' | 'rejected';
    note?: string;
    issues?: Array<{
      field: string;
      severity: 'error' | 'warning' | 'suggestion';
      message: string;
    }>;
  }
) => {
  const uri = `${postUrlApi.submitReviewDecision}/${projectId}/interventions/${interventionUid}/review`;
  const result = await fetchPostCall(uri, dto, token);
  return result;
};

export const publishIntervention = async (
  token: string,
  projectId: string,
  interventionUid: string,
  dto: { note?: string }
) => {
  const uri = `${postUrlApi.publishIntervention}/${projectId}/interventions/${interventionUid}/publish`;
  const result = await fetchPostCall(uri, dto, token);
  return result;
};

export const unpublishIntervention = async (
  token: string,
  projectId: string,
  interventionUid: string,
  dto: { reason: string; createReviewThread?: boolean }
) => {
  const uri = `${postUrlApi.unpublishIntervention}/${projectId}/interventions/${interventionUid}/unpublish`;
  const result = await fetchPostCall(uri, dto, token);
  return result;
};

export const addAdminComment = async (
  token: string,
  projectId: string,
  threadUid: string,
  dto: {
    type: 'general' | 'issue' | 'question' | 'response' | 'resolution';
    message: string;
    parentCommentId?: number;
    targetField?: string;
    targetEntityType?: 'intervention' | 'tree' | 'image';
    targetEntityUid?: string;
    severity?: 'error' | 'warning' | 'suggestion';
  }
) => {
  const uri = `${postUrlApi.addAdminComment}/${projectId}/threads/${threadUid}/comments`;
  const result = await fetchPostCall(uri, dto, token);
  return result;
};

export const addFieldWorkerComment = async (
  token: string,
  threadUid: string,
  dto: {
    type: 'general' | 'issue' | 'question' | 'response' | 'resolution';
    message: string;
    parentCommentId?: number;
    targetField?: string;
    targetEntityType?: 'intervention' | 'tree' | 'image';
    targetEntityUid?: string;
    severity?: 'error' | 'warning' | 'suggestion';
  }
) => {
  const uri = `${postUrlApi.addFieldWorkerComment}/${threadUid}/comments`;
  const result = await fetchPostCall(uri, dto, token);
  return result;
};

export const markIssueAddressed = async (
  token: string,
  commentUid: string,
  dto: { note?: string }
) => {
  const uri = `${postUrlApi.markIssueAddressed}/${commentUid}/addressed`;
  const result = await fetchPostCall(uri, dto, token);
  return result;
};

export const resolveIssue = async (
  token: string,
  projectId: string,
  commentUid: string,
  dto: { note?: string }
) => {
  const uri = `${postUrlApi.resolveIssue}/${projectId}/comments/${commentUid}/resolve`;
  const result = await fetchPostCall(uri, dto, token);
  return result;
};

export const getUserReviewSummary = async (token: string) => {
  const uri = `${getUrlApi.getUserReviewSummary}`;
  const result = await fetchGetCall(uri, token);
  return result;
};

// Check if project requires approval workflow
export const checkProjectRequiresApproval = async (
  token: string,
  projectId: string
) => {
  const uri = `${getUrlApi.getProjectRequiresApproval}/${projectId}/requires-approval`;
  const result = await fetchGetCall(uri, token);
  return result;
};

// ========== Site Approval APIs ==========

export const getSiteReviewQueue = async (
  token: string,
  projectId: string,
  query?: { limit?: number; page?: number; status?: string; search?: string }
) => {
  const queryParams = new URLSearchParams();
  if (query?.limit) queryParams.append('limit', query.limit.toString());
  if (query?.page) queryParams.append('page', query.page.toString());
  if (query?.status) queryParams.append('status', query.status);
  if (query?.search) queryParams.append('search', query.search);
  const queryString = queryParams.toString();
  const uri = queryString
    ? `${getUrlApi.getSiteReviewQueue}/${projectId}/sites/queue?${queryString}`
    : `${getUrlApi.getSiteReviewQueue}/${projectId}/sites/queue`;
  return fetchGetCall(uri, token);
};

export const getCurrentSiteThread = async (token: string, siteUid: string) => {
  const uri = `${getUrlApi.getCurrentSiteThread}/${siteUid}/threads/current`;
  return fetchGetCall(uri, token);
};

export const submitSiteReviewDecision = async (
  token: string,
  projectId: string,
  siteUid: string,
  dto: { decision: 'in_review' | 'approved' | 'rejected'; note?: string }
) => {
  const uri = `${postUrlApi.submitSiteReviewDecision}/${projectId}/sites/${siteUid}/review`;
  return fetchPostCall(uri, dto, token);
};

export const addAdminSiteComment = async (
  token: string,
  projectId: string,
  siteUid: string,
  dto: { type: 'general' | 'issue' | 'question' | 'response' | 'resolution'; message: string }
) => {
  const uri = `${postUrlApi.addAdminSiteComment}/${projectId}/sites/${siteUid}/comment`;
  return fetchPostCall(uri, dto, token);
};

export const addFieldWorkerSiteComment = async (
  token: string,
  siteUid: string,
  dto: { type: 'general' | 'issue' | 'question' | 'response' | 'resolution'; message: string }
) => {
  const uri = `${postUrlApi.addFieldWorkerSiteComment}/${siteUid}/comment`;
  return fetchPostCall(uri, dto, token);
};

export const getWorkspaceReviewQueue = async (
  token: string,
  workspaceUid: string,
  query?: { limit?: number; page?: number; status?: string; search?: string }
) => {
  const queryParams = new URLSearchParams();
  if (query?.limit) queryParams.append('limit', query.limit.toString());
  if (query?.page) queryParams.append('page', query.page.toString());
  if (query?.status) queryParams.append('status', query.status);
  if (query?.search) queryParams.append('search', query.search);
  const queryString = queryParams.toString();
  const uri = queryString
    ? `${getUrlApi.getWorkspaceReviewQueue}/${workspaceUid}/queue?${queryString}`
    : `${getUrlApi.getWorkspaceReviewQueue}/${workspaceUid}/queue`;
  return fetchGetCall(uri, token);
};

export const getWorkspaceSiteReviewQueue = async (
  token: string,
  workspaceUid: string,
  query?: { limit?: number; page?: number; status?: string; search?: string }
) => {
  const queryParams = new URLSearchParams();
  if (query?.limit) queryParams.append('limit', query.limit.toString());
  if (query?.page) queryParams.append('page', query.page.toString());
  if (query?.status) queryParams.append('status', query.status);
  if (query?.search) queryParams.append('search', query.search);
  const queryString = queryParams.toString();
  const uri = queryString
    ? `${getUrlApi.getWorkspaceSiteReviewQueue}/${workspaceUid}/sites/queue?${queryString}`
    : `${getUrlApi.getWorkspaceSiteReviewQueue}/${workspaceUid}/sites/queue`;
  return fetchGetCall(uri, token);
};

// Legacy functions for backward compatibility (can be removed later)
export const getApprovalBoard = getReviewQueue;
export const moveInterventionStatus = submitReviewDecision;
export const addApprovalComment = addFieldWorkerComment;


export const editTree = async (
  token: string,
  treeHid: string,
  projectId: string,
  editData: {
    tag?: string;
    height?: number;
    width?: number;
    plantingDate?: string;
    location?: any;
    image?: string | null;
    species?: {
      scientificSpeciesId: number;
      scientificSpeciesUid?: string;
      speciesName: string;
      commonName?: string;
      interventionSpeciesUid: string;
    };
    speciesCount?: number;
  }
) => {
  const uri = `${putUrlApi.editTree}/${treeHid}/${projectId}/edit`;
  const result = await fetchPutCall(uri, editData, token);
  return result;
};

export const getTreeRecords = async (
  token: string,
  treeHid: string,
  projectId: string,
) => {
  const uri = `${getUrlApi.getTreeRecords}/${treeHid}/${projectId}/records`;
  return fetchGetCall(uri, token);
};

export const addTreeRemeasurement = async (
  token: string,
  treeHid: string,
  projectId: string,
  data: {
    status: 'alive' | 'dead';
    height?: number;
    width?: number;
    notes?: string;
    image?: string;
    recordedAt?: string;
  }
) => {
  const uri = `${putUrlApi.addTreeRemeasurement}/${treeHid}/${projectId}/remeasure`;
  const result = await fetchPostCall(uri, data, token);
  return result;
};


// ---------------------------------------------------------------------------
// Monitoring plots
// ---------------------------------------------------------------------------

// List all monitoring plots for a project (thin list view).
export const getProjectMonitoringPlots = async (token: string, projectUid: string, includeStats = true) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}${includeStats ? '?stats=true' : ''}`
  const result = await fetchGetCall(uri, token)
  return result
}

// Create one plot with its trees and observations inline. Recorded as source
// 'web' server-side, so the project's web approval rule applies.
export const createMonitoringPlot = async (token: string, projectUid: string, params: any) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}/plots`
  const result = await fetchPostCall(uri, params, token)
  return result
}

// Full detail of one plot: geometry, plants + timelines, observations, species.
export const getMonitoringPlotDetail = async (token: string, projectUid: string, plotUid: string) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}/plots/${plotUid}`
  const result = await fetchGetCall(uri, token)
  return result
}

// Edit a plot's metadata. Returns the refreshed detail.
export const updateMonitoringPlot = async (token: string, projectUid: string, plotUid: string, params: any) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}/plots/${plotUid}`
  const result = await fetchPatchCall(uri, params, token)
  return result
}

// Soft-delete a plot.
export const deleteMonitoringPlot = async (token: string, projectUid: string, plotUid: string) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}/plots/${plotUid}`
  const result = await fetchDeleteCall(uri, token)
  return result
}

// Patrols recorded on the mobile app. Owners and admins see every patrol;
// contributors get only their own (the server narrows it).
export const getProjectPatrols = async (
  token: string,
  projectUid: string,
  query: { page?: number; limit?: number; from?: string; to?: string } = {},
) => {
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&')
  const uri = `${getUrlApi.patrols}/projects/${projectUid}${qs ? `?${qs}` : ''}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const getPatrolDetail = async (token: string, projectUid: string, patrolUid: string) => {
  const uri = `${getUrlApi.patrols}/projects/${projectUid}/${patrolUid}`
  const result = await fetchGetCall(uri, token)
  return result
}

export const deletePatrol = async (token: string, projectUid: string, patrolUid: string) => {
  const uri = `${getUrlApi.patrols}/projects/${projectUid}/${patrolUid}`
  const result = await fetchDeleteCall(uri, token)
  return result
}

// Human-reviewed satellite tree counts of an intervention. Every save adds a
// new current count; earlier ones stay as history. Saving never changes the
// intervention's own tree count.
const satelliteCountsUri = (projectUid: string, interventionUid: string) =>
  `${getUrlApi.satelliteCounts}/projects/${projectUid}/interventions/${interventionUid}`

export const getSatelliteCounts = async (token: string, projectUid: string, interventionUid: string) => {
  const result = await fetchGetCall(satelliteCountsUri(projectUid, interventionUid), token)
  return result
}

/** The current count with its points; `data` is null when none is saved. */
export const getLatestSatelliteCount = async (token: string, projectUid: string, interventionUid: string) => {
  const result = await fetchGetCall(`${satelliteCountsUri(projectUid, interventionUid)}/latest`, token)
  return result
}

export const saveSatelliteCount = async (
  token: string,
  projectUid: string,
  interventionUid: string,
  collection: unknown,
) => {
  const result = await fetchPostCall(satelliteCountsUri(projectUid, interventionUid), collection, token)
  return result
}

export const deleteSatelliteCount = async (
  token: string,
  projectUid: string,
  interventionUid: string,
  countUid: string,
) => {
  const result = await fetchDeleteCall(`${satelliteCountsUri(projectUid, interventionUid)}/${countUid}`, token)
  return result
}

// List a project's plot groups with their member plots.
export const getMonitoringPlotGroups = async (token: string, projectUid: string) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}/groups`
  const result = await fetchGetCall(uri, token)
  return result
}

// Create a plot group (optionally attaching plots by uid).
export const createMonitoringPlotGroup = async (token: string, projectUid: string, params: any) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}/groups`
  const result = await fetchPostCall(uri, params, token)
  return result
}

// Rename a group and/or set its exact member plots.
export const updateMonitoringPlotGroup = async (token: string, projectUid: string, groupUid: string, params: any) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}/groups/${groupUid}`
  const result = await fetchPatchCall(uri, params, token)
  return result
}

// Soft-delete a group (member plots untouched).
export const deleteMonitoringPlotGroup = async (token: string, projectUid: string, groupUid: string) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}/groups/${groupUid}`
  const result = await fetchDeleteCall(uri, token)
  return result
}

// Add newly-registered plants to a plot that already exists.
export const addMonitoringPlotPlants = async (token: string, projectUid: string, params: any) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}/plants`
  const result = await fetchPostCall(uri, params, token)
  return result
}

// Add new readings to a plot that already exists.
export const addMonitoringPlotObservations = async (token: string, projectUid: string, params: any) => {
  const uri = `${getUrlApi.monitoringPlots}/projects/${projectUid}/observations`
  const result = await fetchPostCall(uri, params, token)
  return result
}


// ---------------------------------------------------------------------------
// Forms (custom data-collection forms, project-scoped)
// ---------------------------------------------------------------------------

// List a project's forms. Optional status filter ('draft' | 'published').
export const getProjectForms = async (token: string, projectUid: string, status?: 'draft' | 'published') => {
  const uri = status
    ? `${getUrlApi.projectForms}/${projectUid}/forms?status=${status}`
    : `${getUrlApi.projectForms}/${projectUid}/forms`
  const result = await fetchGetCall(uri, token)
  return result
}

// Full detail of one form (sections + fields tree).
export const getProjectForm = async (token: string, projectUid: string, formUid: string) => {
  const uri = `${getUrlApi.projectForms}/${projectUid}/forms/${formUid}`
  const result = await fetchGetCall(uri, token)
  return result
}

// Create a form. Returns the created form with its server-assigned uid.
export const createProjectForm = async (token: string, projectUid: string, params: any) => {
  const uri = `${postUrlApi.projectForms}/${projectUid}/forms`
  const result = await fetchPostCall(uri, params, token)
  return result
}

// Update a form (name, description, status, targeting, schema).
export const updateProjectForm = async (token: string, projectUid: string, formUid: string, params: any) => {
  const uri = `${patchUrlApi.projectForms}/${projectUid}/forms/${formUid}`
  const result = await fetchPatchCall(uri, params, token)
  return result
}

// Soft-delete a form.
export const deleteProjectForm = async (token: string, projectUid: string, formUid: string) => {
  const uri = `${deleteUrlApi.projectForms}/${projectUid}/forms/${formUid}`
  const result = await fetchDeleteCall(uri, token)
  return result
}


// ---------------------------------------------------------------- Data Explorer
//
// All of these aggregate server-side and are scoped to one project plus a date
// range. Pass dates as YYYY-MM-DD; the server pushes endDate to end of day.

const dataExplorerUri = (projectUid: string, path: string, params?: Record<string, any>) => {
  let uri = `${getUrlApi.dataExplorer}/${projectUid}/${path}`
  if (params) {
    const search = new URLSearchParams()
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
    })
    const qs = search.toString()
    if (qs) uri += `?${qs}`
  }
  return uri
}

export const getDataExplorerSummary = async (
  token: string,
  projectUid: string,
  params: { startDate?: string; endDate?: string },
) => fetchGetCall(dataExplorerUri(projectUid, 'summary', params), token)

export const getDataExplorerTreesPlanted = async (
  token: string,
  projectUid: string,
  params: { startDate?: string; endDate?: string; interval?: string },
) => fetchGetCall(dataExplorerUri(projectUid, 'trees-planted', params), token)

export const getDataExplorerSpeciesPlanted = async (
  token: string,
  projectUid: string,
  params: { startDate?: string; endDate?: string; limit?: number },
) => fetchGetCall(dataExplorerUri(projectUid, 'species-planted', params), token)

export const getDataExplorerMapSpecies = async (token: string, projectUid: string) =>
  fetchGetCall(dataExplorerUri(projectUid, 'map/species'), token)

export const getDataExplorerMapSites = async (token: string, projectUid: string) =>
  fetchGetCall(dataExplorerUri(projectUid, 'map/sites'), token)

export const getDataExplorerMapInterventions = async (
  token: string,
  projectUid: string,
  params: { startDate?: string; endDate?: string; species?: string; siteUid?: string; search?: string },
) => fetchGetCall(dataExplorerUri(projectUid, 'map/interventions', params), token)

export const getDataExplorerInterventionDetail = async (
  token: string,
  projectUid: string,
  interventionUid: string,
) => fetchGetCall(dataExplorerUri(projectUid, `map/interventions/${interventionUid}`), token)
// ---------------------------------------------------------------------------
// TreeMatch: plant locations + donations (donations proxied to the TTC backend)
// ---------------------------------------------------------------------------

const toQueryString = (queryParams: Record<string, any>) => {
  const search = new URLSearchParams()
  Object.entries(queryParams || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  })
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

// Paginated matchable plant locations. Filters: page, limit, type (single|multi),
// siteId, noSite, visibility (public|private), interventionStartDate(+To),
// search, onlyAvailable.
export const getTreematchInterventions = async (token: string, projectUid: string, queryParams: Record<string, any> = {}) => {
  const uri = `${getUrlApi.treematch}/${projectUid}/interventions${toQueryString(queryParams)}`
  const result = await fetchGetCall(uri, token)
  return result
}

// Paginated matchable donations, proxied live from the TTC backend, which owns
// them. Filters: page, limit, profileType (individual|company), country
// (ISO-2), sort (oldest|newest), ignored (true returns the ignored set only;
// the two views are never mixed). Units are whole trees (converted
// server-side).
export const getTreematchContributions = async (token: string, projectUid: string, queryParams: Record<string, any> = {}) => {
  const uri = `${getUrlApi.treematch}/${projectUid}/contributions${toQueryString(queryParams)}`
  const result = await fetchGetCall(uri, token)
  return result
}

// Record a match. Pairs only: no absolute totals are sent, because the server
// derives each contribution's new total by summing its own allocation rows, so
// this client can never be stale. One transaction on the server, which writes
// the derived totals to the TTC backend before committing; any TTC rejection
// rolls the whole thing back.
//
// The locations may belong to other projects the caller administers. Returns
// { applied: { [contributionId]: trees } }, TTC's accepted absolute totals.
// A 409 means a plant location does not have that many trees free (the message
// names the HID); a 422 comes from TTC (over-funded, or the contribution is
// ignored). Max MAX_MATCH_PAIRS (2000) pairs per call.
export const postTreematchMatches = async (
  token: string,
  projectUid: string,
  matches: { contributionId: number; interventionUid: string; trees: number }[],
) => {
  const uri = `${postUrlApi.treematch}/${projectUid}/matches`
  const result = await fetchPostCall(uri, { matches }, token)
  return result
}

// --- Auto-match rules -------------------------------------------------------

// Auto-match rules of the project, in priority order. Each item:
// { uid, position, enabled, label, when: { sweep, country?, filters? },
//   prefer: { type, siteUid?, siteName?, onlyApproved? }, orderBy, action }.
export const getTreematchRules = async (token: string, projectUid: string) => {
  const uri = `${getUrlApi.treematch}/${projectUid}/rules`
  const result = await fetchGetCall(uri, token)
  return result
}

// Replace the whole rule list; array order is priority. Rules get fresh uids on
// every save, so the response should replace the local state rather than be
// merged into it.
export const putTreematchRules = async (
  token: string,
  projectUid: string,
  rules: {
    enabled: boolean
    label: string
    when: {
      sweep: string
      country?: string
      filters?: { field: string; op: string; value: string | number | (string | number)[] }[]
    }
    prefer: { type: string; siteUid?: string; onlyApproved?: boolean }
    orderBy: string
    action: string
  }[],
) => {
  const uri = `${putUrlApi.treematch}/${projectUid}/rules`
  const result = await fetchPutCall(uri, { rules }, token)
  return result
}

// --- Auto-match runs --------------------------------------------------------
// A run plans first and stops: this returns 202 with a run whose status is
// still 'planning'. Nothing reaches the donation backend until the plan is
// applied. Poll getTreematchAutomatchRun until the status leaves 'planning'.

export const postTreematchAutomatchRun = async (
  token: string,
  projectUid: string,
  options: { maxTrees?: number } = {},
) => {
  const uri = `${postUrlApi.treematch}/${projectUid}/automatch/runs`
  const result = await fetchPostCall(uri, options, token)
  return result
}

// Returns { uid, status, plan, matchedTrees, contributionsMatched,
// locationsFilled, error, startedAt, plannedAt, finishedAt, expiresAt }.
export const getTreematchAutomatchRun = async (
  token: string,
  projectUid: string,
  runUid: string,
) => {
  const uri = `${getUrlApi.treematch}/${projectUid}/automatch/runs/${runUid}`
  const result = await fetchGetCall(uri, token)
  return result
}

// The most recent run of the project, or null. Used on mount to pick up a plan
// left open by an earlier visit.
export const getTreematchLatestAutomatchRun = async (token: string, projectUid: string) => {
  const uri = `${getUrlApi.treematch}/${projectUid}/automatch/runs/latest`
  const result = await fetchGetCall(uri, token)
  return result
}

// Stop a sweep that is still reading and plan with what it has. Takes effect
// between pages, so the run stays 'planning' for up to one more page.
export const postTreematchAutomatchStop = async (
  token: string,
  projectUid: string,
  runUid: string,
) => {
  const uri = `${postUrlApi.treematch}/${projectUid}/automatch/runs/${runUid}/stop`
  const result = await fetchPostCall(uri, {}, token)
  return result
}

// Write the plan. Goes through the same match path as a manual match, so the
// response is the same { applied } map of absolute totals in whole trees.
//
// `pairs` narrows the write to a subset of the stored plan, which is how the
// review dialog drops links. The tree amounts always come from the plan the
// server holds; this only says which pairs to keep. Omit it to apply all.
export const postTreematchAutomatchApply = async (
  token: string,
  projectUid: string,
  runUid: string,
  pairs?: Array<{ contributionId: number; interventionUid: string }>,
) => {
  const uri = `${postUrlApi.treematch}/${projectUid}/automatch/runs/${runUid}/apply`
  const result = await fetchPostCall(uri, pairs ? { pairs } : {}, token)
  return result
}

// Throw a plan away without writing it. Also frees the project's run slot.
export const deleteTreematchAutomatchRun = async (
  token: string,
  projectUid: string,
  runUid: string,
) => {
  const uri = `${deleteUrlApi.treematch}/${projectUid}/automatch/runs/${runUid}`
  const result = await fetchDeleteCall(uri, token)
  return result
}

// Set or clear the ignore flag on a donation (TTC contribution id). The flag
// lives in TTC; this is a proxy. Ignored donations move to their own list view
// (`ignored=true`) and out of the default one. `reason` is only sent when
// ignoring; TTC clears it on restore.
export const patchTreematchContributionIgnore = async (
  token: string,
  projectUid: string,
  contributionId: number,
  ignored: boolean,
  reason?: string,
) => {
  const uri = `${patchUrlApi.treematch}/${projectUid}/contributions/${contributionId}/ignore`
  const result = await fetchPatchCall(uri, { ignored, ...(ignored && reason ? { reason } : {}) }, token)
  return result
}

/**
 * Public project page settings.
 *
 * Owner or admin only on the server. `enabled` is off on every project until
 * someone turns it on here, so these two calls are the only way a project's
 * work reaches a public URL.
 */
/** One block in a saved public page arrangement. Mirrors the server DTO. */
export interface PublicPageLayoutBlock {
  id: string;
  key: string;
  variant?: string;
  surface?: 'base' | 'detail';
  content?: {
    heading?: string;
    body?: string;
    image?: string;
    caption?: string;
    alt?: string;
    photos?: { folder: string; image: string; caption?: string }[];
  };
}

export const getPublicPageSettings = async (token: string, prid: string) => {
  const uri = `${getUrlApi.publicPageSettings}/${prid}/public-page/settings`;
  const result = await fetchGetCall(uri, token);
  return result;
};

/**
 * `layouts` is a partial, keyed by theme. A theme left out keeps what is
 * stored; a theme sent as `null` drops the override and goes back to that
 * theme's own block list.
 */
export const updatePublicPageSettings = async (
  token: string,
  prid: string,
  payload: {
    enabled?: boolean;
    theme?: string;
    showContributorNames?: boolean;
    layouts?: Record<string, PublicPageLayoutBlock[] | null>;
    /** Uploaded filename, or null to go back to the automatic cover. */
    coverImage?: string | null;
  },
) => {
  const uri = `${patchUrlApi.publicPageSettings}/${prid}/public-page/settings`;
  const result = await fetchPatchCall(uri, payload, token);
  return result;
};

/**
 * Page payload for a preview, ignoring whether the page is published.
 *
 * Owner or admin only, enforced by the server. This is why the preview screen
 * lives at `/preview/:projectUid/:theme` and not under the public `/p/` path:
 * it has to go through an authenticated call rather than the open read.
 */
export const getPublicPagePreview = async (token: string, prid: string, theme?: string) => {
  const query = theme ? `?theme=${encodeURIComponent(theme)}` : '';
  const uri = `${getUrlApi.publicPagePreview}/${prid}/public-page/preview${query}`;
  const result = await fetchGetCall(uri, token);
  return result;
};

/**
 * Photos that can be chosen for the public page's photos block, newest first.
 * Owner or admin only. `data` is `{ items, hasMore }`.
 */
export const getPublicPagePhotos = async (
  token: string,
  prid: string,
  offset = 0,
  limit = 30,
) => {
  const uri = `${getUrlApi.publicPagePreview}/${prid}/public-page/photos?offset=${offset}&limit=${limit}`;
  const result = await fetchGetCall(uri, token);
  return result;
};
