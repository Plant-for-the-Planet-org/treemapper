import { ProjectsService } from './projects.service';
import { projectMember } from '../database/schema';
import { effectiveExtraPermissions } from './extra-permissions.util';

// A role change used to clear the member's home project and workspace, which
// sent them back to first time setup.

function setup(currentRole: string, extraPermissions: string[] | null = null) {
  const updatedTables: unknown[] = [];
  const written: any[] = [];
  const db = {
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: async () => [
            {
              member: { id: 5, projectRole: currentRole, extraPermissions },
              user: { id: 9, uid: 'usr_kim', displayName: 'Kim', email: 'kim@example.org' },
            },
          ],
        }),
      }),
    }),
    update: (table: unknown) => {
      updatedTables.push(table);
      return {
        set: (set: any) => {
          written.push(set);
          return { where: () => ({ returning: async () => [{ id: 5, ...set }] }) };
        },
      };
    },
  };
  const cache = { invalidateUserProject: jest.fn() };
  const audit = { log: jest.fn() };
  const service: any = Object.create(ProjectsService.prototype);
  Object.assign(service, { drizzleService: { db }, projectCacheService: cache, auditLogsService: audit });
  const change = (role: string) =>
    service.updateMemberRole('usr_kim', { role: 'owner', projectId: 1, userId: 2 }, { role }, 'proj_a');
  return { change, updatedTables, written, audit };
}

describe('updateMemberRole', () => {
  it('writes the membership and nothing else', async () => {
    const { change, updatedTables, audit } = setup('contributor');
    const result = await change('observer');
    expect(result).toMatchObject({ statusCode: 200, data: { role: 'observer' } });
    expect(updatedTables).toEqual([projectMember]);
    expect(audit.log).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when the member already has the role', async () => {
    const { change, updatedTables, audit } = setup('contributor');
    expect(await change('contributor')).toMatchObject({ statusCode: 200, code: 'member_role_unchanged' });
    expect(updatedTables).toEqual([]);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('takes the extra rights away with a move to observer', async () => {
    const { change, written, audit } = setup('contributor', ['approve_intervention']);
    await change('observer');
    expect(written[0]).toMatchObject({ projectRole: 'observer', extraPermissions: [] });
    expect(audit.log.mock.calls[0][1].oldValues.extraPermissions).toEqual(['approve_intervention']);
  });

  it('does not bring old rights back when an observer moves up', async () => {
    const { change, written } = setup('observer', ['approve_intervention']);
    await change('contributor');
    expect(written[0].extraPermissions).toEqual([]);
  });

  it('keeps the rights between admin and contributor', async () => {
    const { change, written } = setup('admin', ['approve_site']);
    await change('contributor');
    expect(written[0]).not.toHaveProperty('extraPermissions');
  });
});

describe('effectiveExtraPermissions', () => {
  it('ignores rights stored on an observer, and only there', () => {
    expect(effectiveExtraPermissions('observer', ['approve_site'])).toEqual([]);
    expect(effectiveExtraPermissions('contributor', ['approve_site'])).toEqual(['approve_site']);
    expect(effectiveExtraPermissions('admin', null)).toEqual([]);
  });
});
