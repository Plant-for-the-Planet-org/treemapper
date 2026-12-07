import { toBoundedInt, toLimit, toPageParams } from './paging';

describe('paging', () => {
  it('turns query strings into numbers, so offset + limit is arithmetic', () => {
    const { page, limit, offset } = toPageParams({ page: '2', limit: '10' });
    expect([page, limit, offset]).toEqual([2, 10, 10]);
    expect(offset + limit).toBe(20);
  });

  it('falls back on missing or junk values', () => {
    expect(toPageParams({})).toEqual({ page: 1, limit: 20, offset: 0 });
    expect(toPageParams({ page: 'abc', limit: '' })).toEqual({ page: 1, limit: 20, offset: 0 });
  });

  it('clamps the limit and the page', () => {
    expect(toLimit('100000')).toBe(100);
    expect(toLimit('0')).toBe(1);
    expect(toLimit('-5', 20, 50)).toBe(1);
    expect(toPageParams({ page: '999999' }, { maxPage: 50 }).page).toBe(50);
  });

  it('truncates decimals', () => {
    expect(toBoundedInt(7.9, 1, 1, 10)).toBe(7);
    expect(toBoundedInt('7.9', 1, 1, 10)).toBe(7);
  });
});
