import { mergeLayouts, PublicPageService, withoutStalePicks } from './public-page.service';
import { PublicPageSpecies, resolvePublicPageSettings, splitUnidentified } from './public-page.types';

const text = (key: string) => [{ id: 'text' as const, key, content: { body: 'Hi' } }];

describe('mergeLayouts', () => {
  const saved = { full: text('a'), report: text('b') } as any;

  it('keeps the other themes when one is saved', () => {
    // What a validated DTO looks like: every theme is a key, unsent ones undefined.
    const next = mergeLayouts(saved, { full: undefined, story: text('c') as any, report: undefined });
    expect(Object.keys(next).sort()).toEqual(['full', 'report', 'story']);
  });

  it('drops only the theme sent as null', () => {
    expect(Object.keys(mergeLayouts(saved, { full: null, report: undefined }))).toEqual(['report']);
  });
});

describe('withoutStalePicks', () => {
  const kept = { folder: 'tree' as const, image: '1797753600000-abc1.jpg' };
  const gone = { folder: 'tree' as const, image: '1797753600000-abc2.jpg' };
  const resolved = { 'tree/1797753600000-abc1.jpg': {} } as any;

  it('removes picks that no longer resolve, inside columns too', () => {
    const photos = { id: 'photos', key: 'p', content: { photos: [kept, gone] } } as any;
    const out = withoutStalePicks([photos, { id: 'columns', key: 'c', columns: [[photos], []] } as any], resolved)!;
    expect(out[0].content?.photos).toEqual([kept]);
    expect(out[1].columns?.[0][0].content?.photos).toEqual([kept]);
  });
});

describe('splitUnidentified', () => {
  const row = (scientificName: string | null, trees: number, commonName: string | null = null) =>
    ({ uid: null, scientificName, commonName, trees }) as PublicPageSpecies;

  it('puts every tree without a species in one row and keeps the order of the rest', () => {
    const { identified, unidentified } = splitUnidentified([
      row('Quercus robur', 9),
      row('Unknown', 5),
      row('Fagus sylvatica', 4),
      row(' unknown ', 2),
      row(null, 1),
    ]);
    expect(identified.map((r) => r.scientificName)).toEqual(['Quercus robur', 'Fagus sylvatica']);
    expect(unidentified).toMatchObject({ scientificName: null, commonName: null, trees: 8 });
  });

  it('keeps a row that has only a common name, and adds no row when all are known', () => {
    const { identified, unidentified } = splitUnidentified([row(null, 3, 'Oak'), row('Unknown', 2, 'Beech')]);
    expect(identified).toHaveLength(2);
    expect(unidentified).toBeNull();
  });
});

describe('taking a page down while it is being built', () => {
  it('does not leave the old page in the cache', async () => {
    const cache = new Map<string, unknown>();
    const stored = { metadata: { publicPage: { enabled: true } } };
    const tx = {
      select: () => ({
        from: () => ({
          where: () => ({ limit: () => ({ for: async () => [{ uid: 'proj_1', slug: 'forest', ...stored }] }) }),
        }),
      }),
      update: () => ({ set: () => ({ where: async () => undefined }) }),
    };
    const service = new PublicPageService(
      { db: { transaction: (run: any) => run(tx) } } as any,
      {
        get: async (key: string) => cache.get(key),
        set: async (key: string, value: unknown) => void cache.set(key, value),
        delete: async (key: string) => void cache.delete(key),
      } as any,
    );
    let finishBuild = () => undefined as void;
    const building = new Promise<void>((resolve) => (finishBuild = resolve));
    jest.spyOn(service as any, 'loadProject').mockResolvedValue({ id: 1, uid: 'proj_1', ...stored });
    jest.spyOn(service as any, 'buildPage').mockImplementation(async () => {
      await building;
      return { layout: null, photoPicks: {} };
    });

    const visitor = service.getPublicPage('forest');
    await new Promise(setImmediate);
    const save = service.updateSettings(1, { enabled: false } as any);
    await new Promise(setImmediate);
    finishBuild();
    await Promise.all([visitor, save]);

    expect(cache.has('public-page:forest')).toBe(false);
  });
});

describe('people on the page', () => {
  // The first query is the count, the second the people themselves.
  const serviceFor = (people: unknown[]) => {
    const list = jest.fn(async () => people);
    const grouped = { groupBy: () => ({ orderBy: () => ({ limit: list }) }) };
    const select = jest.fn((fields: object) => ({
      from: () =>
        'count' in fields
          ? { where: async () => [{ count: '14' }] }
          : { innerJoin: () => ({ where: () => grouped }) },
    }));
    return { list, service: new PublicPageService({ db: { select } } as any, {} as any) as any };
  };
  const people = [
    { displayName: 'Ana Moreno', image: null, isPrivate: false },
    { displayName: 'Jo Reyes', image: null, isPrivate: true },
  ];

  it('publishes only how many there are by default, no initials', async () => {
    const { service, list } = serviceFor(people);
    expect(await service.loadPeople(1, resolvePublicPageSettings({}))).toEqual({ count: 14, members: [] });
    expect(list).not.toHaveBeenCalled();
  });

  it('shows names once the project turned them on, and initials for a private profile', async () => {
    const { service } = serviceFor(people);
    const settings = resolvePublicPageSettings({ publicPage: { showContributorNames: true } });
    expect(await service.loadPeople(1, settings)).toEqual({
      count: 14,
      members: [
        { initials: 'AM', name: 'Ana Moreno', image: null },
        { initials: 'JR', name: null, image: null },
      ],
    });
  });
});
