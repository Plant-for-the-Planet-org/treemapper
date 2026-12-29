import { PgDialect } from 'drizzle-orm/pg-core';
import { ExternalService, externalMetadata } from './external.service';

// The payload build itself is plain database reads; what these cover is the
// layer in front of it: the cache, and sharing one build between concurrent
// requests, which is what keeps a large project from being built several
// times at once.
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

  const setup = () => {
    const cache = makeCache();
    const service = new ExternalService({} as any, cache as any);
    const build = jest.spyOn(service as any, 'buildProjectInterventions');
    return { cache, service, build };
  };

  // Lets every pending cache lookup resolve before the test moves on.
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it('shares one build between concurrent requests for the same project', async () => {
    const { service, build } = setup();
    let release!: (rows: any[]) => void;
    build.mockImplementation(() => new Promise((resolve) => (release = resolve)));

    const requests = [1, 2, 3].map(() => service.getProjectInterventions('proj_a'));
    await settle();
    release([{ id: 'int_1' }]);
    const results = await Promise.all(requests);

    expect(build).toHaveBeenCalledTimes(1);
    expect(results).toEqual([[{ id: 'int_1' }], [{ id: 'int_1' }], [{ id: 'int_1' }]]);
  });

  it('builds different projects separately', async () => {
    const { service, build } = setup();
    build.mockImplementation(async (uid: string) => [{ id: uid }]);

    const [a, b] = await Promise.all([
      service.getProjectInterventions('proj_a'),
      service.getProjectInterventions('proj_b'),
    ]);

    expect(build).toHaveBeenCalledTimes(2);
    expect(a).toEqual([{ id: 'proj_a' }]);
    expect(b).toEqual([{ id: 'proj_b' }]);
  });

  it('serves a cached payload without building', async () => {
    const { cache, service, build } = setup();
    cache.store.set('external:interventions:proj_a', [{ id: 'cached' }]);

    await expect(service.getProjectInterventions('proj_a')).resolves.toEqual([{ id: 'cached' }]);
    expect(build).not.toHaveBeenCalled();
  });

  it('does not keep a failed build, so the next request tries again', async () => {
    const { service, build } = setup();
    build
      .mockImplementationOnce(async () => {
        throw new Error('database unavailable');
      })
      .mockImplementationOnce(async () => [{ id: 'int_1' }]);

    await expect(service.getProjectInterventions('proj_a')).rejects.toThrow('database unavailable');
    await expect(service.getProjectInterventions('proj_a')).resolves.toEqual([{ id: 'int_1' }]);
    expect(build).toHaveBeenCalledTimes(2);
  });
});

// The conditions are read from the real queries, so removing one of these rules
// breaks a test.
describe('ExternalService: what may be published', () => {
  const dialect = new PgDialect();

  // Answers each query in turn with the given rows and keeps its condition.
  const setup = (...answers: any[][]) => {
    const conditions: { sql: string; params: unknown[] }[] = [];
    const db = {
      select: () => {
        const rows = answers.shift() ?? [];
        const query: any = {
          where: (condition: any) => {
            conditions.push(dialect.sqlToQuery(condition));
            return query;
          },
          then: (resolve: any, reject: any) => Promise.resolve(rows).then(resolve, reject),
        };
        for (const step of ['from', 'innerJoin', 'leftJoin', 'limit']) query[step] = () => query;
        return query;
      },
    };
    const cache = { get: async () => null, set: async () => undefined };
    return { service: new ExternalService({ db } as any, cache as any), conditions, cache };
  };

  it('looks up projects that are not suspended or disabled, and answers 404 for the rest', async () => {
    const { service, conditions } = setup([]);

    await expect(service.getOpenProjectInterventions('proj_a')).rejects.toMatchObject({ status: 404 });
    expect(conditions).toHaveLength(1);
    expect(conditions[0].sql).toMatch(/"project"\."status" not in \(/);
    expect(conditions[0].params).toEqual(expect.arrayContaining(['suspended', 'disabled']));
  });

  it('does not open a project of another workspace, not even when a key already filled the cache', async () => {
    const { service, cache } = setup([{ uid: 'proj_a', slug: 'private-projects', type: 'private' }]);
    cache.get = async () => [{ id: 'int_1' }] as any;

    await expect(service.getOpenProjectInterventions('proj_a')).rejects.toMatchObject({ status: 404 });
    await expect(service.getProjectInterventions('proj_a')).resolves.toEqual([{ id: 'int_1' }]);
  });

  it('gives any project to a caller that was checked before, such as the project API', async () => {
    const { service, conditions } = setup([]);

    await expect(service.getProjectInterventions('proj_a')).resolves.toEqual([]);
    expect(conditions).toHaveLength(1);
    expect(conditions[0].sql).not.toContain('"project"."is_public"');
  });

  it('leaves planned interventions out', async () => {
    const { service, conditions } = setup([{ uid: 'proj_a', slug: 'platform-projects', type: 'platform' }], []);

    await expect(service.getOpenProjectInterventions('proj_a')).resolves.toEqual([]);
    expect(conditions).toHaveLength(2);
    expect(conditions[1].sql).toContain(`"intervention"."status" IS DISTINCT FROM 'planning'`);
    expect(conditions[1].sql).toContain('"intervention"."review_status" is null');
  });
});

describe('externalMetadata', () => {

  it('drops the private part and keeps the rest', () => {
    const metadata = {
      public: { note: 'ok' },
      private: { 'email-address': 'someone@example.org' },
      app: { appVersion: '3.0.8' },
    };
    expect(externalMetadata(metadata)).toEqual({ public: { note: 'ok' }, app: { appVersion: '3.0.8' } });
  });

  it('drops the phone position the app stores with each record', () => {
    const metadata = {
      app: { appVersion: '3.0.10', deviceLocation: { type: 'Point', coordinates: [79.1, 21.3] } },
    };
    expect(externalMetadata(metadata)).toEqual({ app: { appVersion: '3.0.10' } });
    // The stored record itself must not change.
    expect(metadata.app.deviceLocation).toBeDefined();
  });

  it('drops names and contacts of people, wherever they were written', () => {
    const metadata = {
      beneficiary: 'A Person',
      personName: 'A Person',
      locationName: 'North field',
      public: {
        'name-lider': 'A Person',
        'nombre-del-líder': 'A Person',
        'planter-name-2': 'A Person',
        'full-name': 'A Person',
        'phone-number': '123',
        'common-name': 'Oak',
        'nombre-cientifico': 'Quercus',
        'leader-tree': 'yes',
        'number-of-people': 4,
      },
    };
    expect(externalMetadata(metadata)).toEqual({
      locationName: 'North field',
      public: { 'common-name': 'Oak', 'nombre-cientifico': 'Quercus', 'leader-tree': 'yes', 'number-of-people': 4 },
    });
    expect(metadata.public['name-lider']).toBeDefined();
  });

  it('returns an empty object for missing or odd values', () => {
    expect(externalMetadata(null)).toEqual({});
    expect(externalMetadata(undefined)).toEqual({});
    expect(externalMetadata('text')).toEqual({});
    expect(externalMetadata([1, 2])).toEqual({});
  });
});
