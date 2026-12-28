import { create } from 'zustand'
import { ProjectWithUserRoleI } from '../types/interface.app'

interface ProjectStore {
  projects: ProjectWithUserRoleI[]
  /** The list has arrived. It can be empty: not everyone is in a project. */
  projectsLoaded: boolean
  selectedProject: ProjectWithUserRoleI | null
  addProjects: (p: ProjectWithUserRoleI[]) => void
  selectProject: (p: ProjectWithUserRoleI) => void
  loading?: boolean
  error?: string
  selectedWorkspce: WorkspaceSummary | null
  workspace: Array<WorkspaceSummary>
  addWorkspace: (p: Array<WorkspaceSummary>) => void
  setDefaultWorkspce: (p: WorkspaceSummary) => void
}

interface WorkspaceSummary {
  name: string
  uid: string
  userRole: string
  type: string
  slug?: string
}

// Create the typed store
const useStore = create<ProjectStore>(set => ({
  projects: [],
  projectsLoaded: false,
  selectedProject: null,
  addProjects: p => set(state => ({ ...state, projects: p, projectsLoaded: true, loading: false })),
  selectProject: p => set(state => ({ ...state, selectedProject: p })),
  loading: false,
  error: '',
  workspace: [],
  addWorkspace: p => set(state => ({ ...state, workspace: p })),
  setDefaultWorkspce: p => set(state => ({ ...state, selectedWorkspce: p })),
  selectedWorkspce: null
}))

export default useStore
