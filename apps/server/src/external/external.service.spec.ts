import { NotFoundException } from '@nestjs/common';
import { ExternalService } from './external.service';

// The page build itself is plain database reads; what these cover is the
// layer in front of it: the opt-in switch, the cache, and sharing one build
// between concurrent requests, which is what keeps the same page from being
// built several times at once.
describe('ExternalService.getProjectInterventions', () => {
  const makeCache = () => {
    const store = new Map<string, unknown>();
    return {
      get: jest.fn(async (key: string) => (store.has(key) ? store.get(key) : null)),
      set: jest.fn(async (key: string, value: unknown) => {
        store.set(key, value);
      }),
      store,
    };
  };

  // Stands in for the one project lookup: select().from().where().limit().
  const makeDb = (rows: any[]) => {
    const query: any = {
      from: () => query,
      where: () => query,
      limit: async () => rows,
    };
    return { db: { select: () => query } };
  };

  const enabledProject = { id: 7, metadata: { externalApi: { enabled: true } } };

  const setup = (rows: any[] = [enabledProject]) => {
    const cache = makeCache();
    const service = new ExternalService(makeDb(rows) as any, cache as any);
    const build = jest.spyOn(service as any, 'buildPage');
    return { cache, service, build };
  };

  const page = (id: string, pageNo = 1) => ({ items: [{ id }], total: 1, page: pageNo, limit: 500 });

  // Lets every pending lookup resolve before the test moves on.
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it('shares one build between concurrent requests for the same page', async () => {
    const { service, build } = setup();
    let release!: (result: any) => void;
    build.mockImplementation(() => new Promise((resolve) => (release = resolve)));

    const requests = [1, 2, 3].map(() => service.getProjectInterventions('proj_a', 1, 500));
    await settle();
    release(page('int_1'));
    const results = await Promise.all(requests);

    expect(build).toHaveBeenCalledTimes(1);
    expect(results).toEqual([page('int_1'), page('int_1'), page('int_1')]);
  });

  it('builds different pages separately', async () => {
    const { service, build } = setup();
    build.mockImplementation(async (_projectId: number, pageNo: number) => page(`p${pageNo}`, pageNo));

    const [first, second] = await Promise.all([
      service.getProjectInterventions('proj_a', 1, 500),
      service.getProjectInterventions('proj_a', 2, 500),
    ]);

    expect(build).toHaveBeenCalledTimes(2);
    expect(first).toEqual(page('p1', 1));
    expect(second).toEqual(page('p2', 2));
  });

  it('serves a cached page without building', async () => {
    const { cache, service, build } = setup();
    cache.store.set('external:interventions:proj_a:1:500', page('cached'));

    await expect(service.getProjectInterventions('proj_a', 1, 500)).resolves.toEqual(page('cached'));
    expect(build).not.toHaveBeenCalled();
  });

  it('answers 404 once the API is switched off, even with the page cached', async () => {
    const { cache, service, build } = setup([{ id: 7, metadata: { externalApi: { enabled: false } } }]);
    cache.store.set('external:interventions:proj_a:1:500', page('cached'));

    await expect(service.getProjectInterventions('proj_a', 1, 500)).rejects.toThrow(NotFoundException);
    expect(build).not.toHaveBeenCalled();
  });

  it('does not keep a failed build, so the next request tries again', async () => {
    const { service, build } = setup();
    build
      .mockImplementationOnce(async () => {
        throw new Error('database unavailable');
      })
      .mockImplementationOnce(async () => page('int_1'));

    await expect(service.getProjectInterventions('proj_a', 1, 500)).rejects.toThrow('database unavailable');
    await expect(service.getProjectInterventions('proj_a', 1, 500)).resolves.toEqual(page('int_1'));
    expect(build).toHaveBeenCalledTimes(2);
  });
});
