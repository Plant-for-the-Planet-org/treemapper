import { WorkspaceService } from './workspace.service';
import { diffApprovalSettings } from '../approval-board/approval.util';
import { DEFAULT_WORKSPACE_SETTINGS, project, workspace } from '../database/schema';

// Saving workspace settings used to write the approval settings onto every
// project of the workspace on every save, changed or not.

function setup(stored: Record<string, unknown> = {}) {
  const updates: { table: unknown; set: any }[] = [];
  const db: any = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ settings: stored }] }) }) }),
    update: (table: unknown) => ({
      set: (set: any) => {
        updates.push({ table, set });
        return { where: () => ({ returning: async () => [{ id: 1, settings: set.settings }] }) };
      },
    }),
  };
  db.transaction = (fn: (tx: any) => any) => fn(db);
  const service = new WorkspaceService({ db } as any, {} as any, {} as any, { log: jest.fn() } as any);
  return {
    service,
    projectUpdates: () => updates.filter((u) => u.table === project).map((u) => u.set),
    savedSettings: () => updates.find((u) => u.table === workspace)?.set.settings,
  };
}

describe('updateWorkspaceSettings', () => {
  it('does not touch projects when the whole object is sent unchanged', async () => {
    const { service, projectUpdates } = setup();
    await service.updateWorkspaceSettings('ws', { ...DEFAULT_WORKSPACE_SETTINGS });
    expect(projectUpdates()).toEqual([]);
  });

  it('pushes only the approval part that changed', async () => {
    const { service, projectUpdates } = setup();
    await service.updateWorkspaceSettings('ws', { ...DEFAULT_WORKSPACE_SETTINGS, approvalBoardEnabled: true });
    expect(projectUpdates()).toEqual([{ approvalBoardEnabled: true }]);
  });

  it('keeps stored values for fields the client left out', async () => {
    // A validated body carries the fields nobody sent as undefined.
    const { service, savedSettings } = setup({ maxProjects: 7, approvalBoardEnabled: true });
    await service.updateWorkspaceSettings('ws', {
      allowMemberInvites: true,
      maxProjects: undefined,
      approvalBoardEnabled: undefined,
    });
    expect(savedSettings()).toMatchObject({ allowMemberInvites: true, maxProjects: 7, approvalBoardEnabled: true });
  });
});

describe('diffApprovalSettings', () => {
  const base = DEFAULT_WORKSPACE_SETTINGS.approvalSettings;

  it('treats a missing field as its default', () => {
    expect(diffApprovalSettings(null, base)).toBeNull();
    expect(diffApprovalSettings({} as any, base)).toBeNull();
  });

  it('returns only what differs', () => {
    expect(diffApprovalSettings(base, { ...base, sources: { ...base.sources, bulk: false } })).toEqual({
      sources: { bulk: false },
    });
    expect(diffApprovalSettings(base, { ...base, siteApprovalRequired: false })).toEqual({
      sources: {},
      siteApprovalRequired: false,
    });
  });
});
