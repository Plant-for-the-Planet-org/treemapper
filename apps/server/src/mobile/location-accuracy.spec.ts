import { readTreeLocationAccuracy, toAccuracyColumn } from './location-accuracy';

describe('tree location accuracy', () => {
  it('reads the accuracy the app puts in metadata.app', () => {
    expect(readTreeLocationAccuracy({ app: { locationAccuracy: 4.25 } })).toBe('4.25');
    expect(readTreeLocationAccuracy({ app: { locationAccuracy: '12.5' }, public: {} })).toBe('12.50');
  });

  it('treats a missing or malformed metadata block as unknown', () => {
    expect(readTreeLocationAccuracy(null)).toBeNull();
    expect(readTreeLocationAccuracy(undefined)).toBeNull();
    expect(readTreeLocationAccuracy({})).toBeNull();
    expect(readTreeLocationAccuracy({ app: 'x' })).toBeNull();
    expect(readTreeLocationAccuracy({ app: {} })).toBeNull();
  });

  it('refuses what the column cannot hold or a receiver cannot report', () => {
    expect(toAccuracyColumn(0)).toBeNull();
    expect(toAccuracyColumn(-3)).toBeNull();
    expect(toAccuracyColumn(10000)).toBeNull();
    expect(toAccuracyColumn(Number.NaN)).toBeNull();
    expect(toAccuracyColumn(Number.POSITIVE_INFINITY)).toBeNull();
    expect(toAccuracyColumn('')).toBeNull();
    expect(toAccuracyColumn('abc')).toBeNull();
    expect(toAccuracyColumn({})).toBeNull();
    expect(toAccuracyColumn(true)).toBeNull();
  });

  it('keeps the bounds the column allows, and never stores a perfect 0.00', () => {
    expect(toAccuracyColumn(9999.99)).toBe('9999.99');
    expect(toAccuracyColumn(0.01)).toBe('0.01');
    expect(toAccuracyColumn(0.004)).toBeNull();
  });
});
