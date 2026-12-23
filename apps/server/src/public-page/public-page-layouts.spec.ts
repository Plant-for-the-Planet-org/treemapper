import { mergeLayouts, withoutStalePicks } from './public-page.service';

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
