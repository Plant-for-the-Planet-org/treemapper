// Who may do what inside a project.
//
// The same role rule was written out by hand in the sidebar, in each page, and
// again on the server. Three copies drift: a page can end up more permissive
// than the API it calls, or a nav item can stay visible for someone the server
// will reject. These constants are the client-side half of the pair; the server
// half is the `@ProjectRoles(...)` decorator on each route, and the two must be
// kept in step.

export const PROJECT_ADMIN_ROLES = ['owner', 'admin'] as const
export const PROJECT_WRITE_ROLES = ['owner', 'admin', 'contributor'] as const

export type ProjectRole = string | null | undefined

/**
 * Owner or admin. Matches `@ProjectRoles('owner', 'admin')` on the server.
 *
 * Note this is a UX gate, not a security boundary: it decides what to render,
 * while the API decides what data anyone actually gets. Never rely on it alone
 * to protect something.
 */
export function isProjectAdmin(role: ProjectRole): boolean {
  return PROJECT_ADMIN_ROLES.includes(role as (typeof PROJECT_ADMIN_ROLES)[number])
}

/** Owner, admin or contributor. Matches `@ProjectRoles('owner', 'admin', 'contributor')`. */
export function canWriteToProject(role: ProjectRole): boolean {
  return PROJECT_WRITE_ROLES.includes(role as (typeof PROJECT_WRITE_ROLES)[number])
}

/** The project fields the rules below read, as the server sends them. */
export interface AccessProject {
  userRole?: string | null
  extraPermissions?: string[] | null
  isPlatform?: boolean
  workspace?: { uid?: string } | null
}

/**
 * What the signed-in person may open and do in a project. The menu, the page
 * gates and the buttons all read this, so they cannot disagree.
 *
 * `extraPermissions` are rights an admin granted on the Team page, the client
 * half of `@ProjectPermissions(...)`. The server never sends any for an
 * observer.
 */
export function getProjectAccess(
  project: AccessProject | null | undefined,
  { isWorkspaceOwner = false, isSuperAdmin = false, isActingSuperAdmin = false } = {},
) {
  const role = project?.userRole
  const isAdmin = isProjectAdmin(role)
  const canWrite = canWriteToProject(role)
  const has = (permission: string) => !!project?.extraPermissions?.includes(permission)
  // On a platform project the role is not enough to decide on a review: it
  // takes the workspace owner or the permission. A superadmin may always decide
  // (ApprovalDecisionGuard).
  const decidesByRole = isSuperAdmin || (isAdmin && (!project?.isPlatform || isWorkspaceOwner))

  const viewInterventionReviews = isAdmin || has('approve_intervention')
  const viewSiteReviews = isAdmin || has('approve_site')

  return {
    isAdmin,
    canWrite,
    openTeam: isAdmin,
    // Wider than the role: the settings page lets these two edit as well.
    openSettings: isAdmin || isWorkspaceOwner || isActingSuperAdmin,
    openForms: isAdmin || has('manage_form'),
    openApprovals: viewInterventionReviews || viewSiteReviews,
    viewInterventionReviews,
    viewSiteReviews,
    decideInterventions: decidesByRole || has('approve_intervention'),
    decideSites: decidesByRole || has('approve_site'),
    addSite: isAdmin || has('add_site'),
    showPlots: canWrite,
  }
}

export type ProjectAccess = ReturnType<typeof getProjectAccess>
