'use client';

import { useParams } from 'next/navigation';
import { Lock } from 'lucide-react';
import useProjectStore from '@shared-core/store/useProjectStore';
import { canWriteToProject } from '@/lib/projectAccess';
import PatrolsScreen from './component/PatrolsScreen';

// Patrols are recorded on the mobile app and reviewed here. Owners and admins
// see every patrol of the project; contributors see only their own (the
// server narrows the list, matching `@ProjectRoles('owner', 'admin',
// 'contributor')` plus the per-user filter in PatrolsService). Observers have
// no route at all, so they get this panel instead of a failed request.
//
// A UX gate, not the boundary: the server decides what anyone actually gets.
export default function PatrolsPage() {
  const { projectUid } = useParams<{ projectUid: string }>();
  const projects = useProjectStore((s) => s.projects);
  const project = projects.find((p) => p.uid === projectUid);

  if (!canWriteToProject(project?.userRole)) {
    return (
      <div className="flex min-h-0 w-full flex-1 items-center justify-center bg-muted/30 p-6">
        <div className="max-w-sm rounded-xl border border-border bg-background px-6 py-8 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted">
            <Lock size={18} className="text-muted-foreground" />
          </div>
          <h2 className="text-[15px] font-semibold text-foreground">You cannot open patrols</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Patrols are open to this project&apos;s owners, admins and contributors.
          </p>
        </div>
      </div>
    );
  }

  return <PatrolsScreen projectUid={projectUid} role={project?.userRole ?? ''} />;
}
