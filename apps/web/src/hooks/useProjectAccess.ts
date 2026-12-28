import { useMemo } from 'react'
import useProjectStore from '@shared-core/store/useProjectStore'
import { useUserStore } from '@shared-core/store/useUserStore'
import { getProjectAccess } from '@/lib/projectAccess'
import type { ProjectAccess } from '@/lib/projectAccess'

/** What the signed-in person may open and do in the selected project. */
export function useProjectAccess(): ProjectAccess {
  const project = useProjectStore(state => state.selectedProject)
  const workspaces = useProjectStore(state => state.workspace)
  const isSuperAdmin = useUserStore(
    state => state.user?.type === 'superadmin' && !state.user?.impersonated
  )
  // A superadmin signed in as someone else.
  const isActingSuperAdmin = useUserStore(
    state => state.user?.type === 'superadmin' && !!state.user?.impersonated
  )
  return useMemo(() => {
    const ws = workspaces.find(w => w.uid === project?.workspace?.uid)
    return getProjectAccess(project, { isWorkspaceOwner: ws?.userRole === 'owner', isSuperAdmin, isActingSuperAdmin })
  }, [project, workspaces, isSuperAdmin, isActingSuperAdmin])
}
