import useProjectStore from '@shared-core/store/useProjectStore'
import { isProjectAdmin } from '@/lib/projectAccess'

/**
 * Whether the user may edit records (interventions, species, trees) in the
 * selected project as an admin.
 *
 * True for a project owner or admin, and also for an owner or admin of the
 * project's workspace, whatever their own project role. That second half is
 * the client side of `@AllowWorkspaceAdminEdit()` on the intervention edit
 * routes; keep the two in step. Like every role check in the client, this
 * only decides what to show: the server decides what is saved.
 */
export function useCanEditProjectData(): boolean {
  const selectedProject = useProjectStore(state => state.selectedProject)
  const workspaces = useProjectStore(state => state.workspace)
  if (isProjectAdmin(selectedProject?.userRole)) return true
  const workspaceUid = selectedProject?.workspace?.uid
  if (!workspaceUid) return false
  const ws = workspaces.find(w => w.uid === workspaceUid)
  return ws?.userRole === 'owner' || ws?.userRole === 'admin'
}
