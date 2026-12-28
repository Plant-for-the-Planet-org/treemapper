import { ProjectsService } from './projects.service';

// The dashboard deletes a link by its uid. A new link came back without one, so
// it could not be deleted until the list was loaded again.

describe('createInviteLink', () => {
  it('returns the uid the link was saved under', async () => {
    let saved: any;
    const db = {
      insert: () => ({
        values: (row: any) => {
          saved = row;
          return { returning: async () => [row] };
        },
      }),
    };
    const service: any = Object.create(ProjectsService.prototype);
    Object.assign(service, { drizzleService: { db } });

    const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const result = await service.createInviteLink({ projectId: 1, userId: 2 }, { expiry });

    expect(result).toMatchObject({ statusCode: 201, data: { uid: saved.uid, link: saved.token } });
    expect(saved.uid).toBeTruthy();
  });
});
