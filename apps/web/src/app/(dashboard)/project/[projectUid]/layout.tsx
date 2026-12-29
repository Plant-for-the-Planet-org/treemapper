"use client";

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import useProjectStore from '@shared-core/store/useProjectStore';
import { getProjectAccess, selectOrg } from '@shared-core/fetchApi/api.fetch';
import type { ProjectWithUserRoleI } from '@shared-core/types/interface.app';
import { useToken } from '@/context/useTokenContext';
import Spinner from '@/component/Spinner';
import { LoadFailed } from '@/component/LoadFailed';

// The server answered and said no. Anything else (no network, a server fault, too
// many requests) says nothing about the project.
const isRefusal = (status?: number) =>
  !!status && status >= 400 && status < 500 && ![401, 408, 429].includes(status);

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const { projectUid } = useParams<{ projectUid: string }>();
  const router = useRouter();
  const { accessToken } = useToken();

  const projects = useProjectStore(state => state.projects);
  const projectsLoaded = useProjectStore(state => state.projectsLoaded);
  const selectedProject = useProjectStore(state => state.selectedProject);
  const selectProject = useProjectStore(state => state.selectProject);
  const workspace = useProjectStore(state => state.workspace);
  const selectedWorkspce = useProjectStore(state => state.selectedWorkspce);
  const setDefaultWorkspce = useProjectStore(state => state.setDefaultWorkspce);

  const addProjects = useProjectStore(state => state.addProjects);

  const project = projects.find(p => p.uid === projectUid);

  // The project list holds only projects the user is a member of. A workspace
  // owner/admin may open any project of their workspace (the server treats
  // them as a project admin), so a project missing from the list is asked for
  // once by uid and, if the server grants access, added to the list. Listing
  // every project of the shared workspaces instead would put thousands into
  // the switcher. The result is kept so a later list reload cannot drop it.
  const [access, setAccess] = useState<
    { uid: string; state: 'loading' | 'denied' | 'failed' } | { uid: string; state: 'ok'; project: ProjectWithUserRoleI }
  >();
  useEffect(() => {
    if (project || !projectsLoaded || !accessToken || !projectUid) return;
    if (access?.uid === projectUid) {
      if (access.state === 'ok') {
        const current = useProjectStore.getState().projects;
        if (!current.some(p => p.uid === projectUid)) addProjects([...current, access.project]);
      }
      return;
    }
    setAccess({ uid: projectUid, state: 'loading' });
    getProjectAccess(accessToken, projectUid)
      .then(res => {
        const found = res?.statusCode === 200 ? (res.data as ProjectWithUserRoleI) : null;
        if (!found || found.uid !== projectUid) {
          setAccess({ uid: projectUid, state: isRefusal(res?.statusCode) ? 'denied' : 'failed' });
          return;
        }
        setAccess({ uid: projectUid, state: 'ok', project: found });
        const current = useProjectStore.getState().projects;
        if (!current.some(p => p.uid === projectUid)) addProjects([...current, found]);
      })
      .catch(() => setAccess({ uid: projectUid, state: 'failed' }));
  }, [project, projectsLoaded, projects, accessToken, projectUid, access, addProjects]);

  // URL is the source of truth: hydrate the store from the path param.
  useEffect(() => {
    if (project && selectedProject?.uid !== project.uid) {
      selectProject(project);
      const ws = workspace.find(w => w.uid === project.workspace?.uid);
      if (ws) {
        setDefaultWorkspce(ws);
        // Keep the server-side primary workspace in sync so workspace-scoped
        // operations (e.g. creation) target this project's workspace, not a
        // stale default left over from before the deep link.
        if (ws.uid !== selectedWorkspce?.uid && accessToken) {
          selectOrg(accessToken, { workspaceUid: ws.uid, projectUid: project.uid }).catch(() => {});
        }
      }
    }
  }, [project, selectedProject, selectProject, workspace, selectedWorkspce, setDefaultWorkspce, accessToken]);

  // Projects not loaded yet.
  if (!projectsLoaded) {
    return (
      <div className="h-full w-full flex items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (!project && access?.uid === projectUid && access.state === 'failed') {
    return (
      <LoadFailed
        title="Could not open the project"
        // Without an answer the effect above asks again.
        onRetry={() => setAccess(undefined)}
        className="h-full w-full"
      />
    );
  }

  // Not in the list yet: still asking the server whether it can be opened.
  if (!project && !(access?.uid === projectUid && access.state === 'denied')) {
    return (
      <div className="h-full w-full flex items-center justify-center">
        <Spinner />
      </div>
    );
  }

  // Project id in the URL is not one this user can access.
  if (!project) {
    // Someone in no project at all has no dashboard to go back to.
    const inNoProject = projects.length === 0;
    return (
      <div className="h-full w-full flex flex-col items-center justify-center gap-4 p-8 text-center">
        <h2 className="text-lg font-semibold">Project not found</h2>
        <p className="text-sm text-muted-foreground max-w-md">
          This project does not exist or you do not have access to it.
          {inNoProject && ' You are not in any other project yet.'}
        </p>
        <button
          onClick={() => router.push(inNoProject ? '/onboard' : '/')}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 transition hover:bg-gray-100"
        >
          {inNoProject ? 'Create or join a project' : 'Go to dashboard'}
        </button>
      </div>
    );
  }

  // Wait for the store to reflect the URL before rendering children.
  if (selectedProject?.uid !== project.uid) {
    return (
      <div className="h-full w-full flex items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return <>{children}</>;
}
