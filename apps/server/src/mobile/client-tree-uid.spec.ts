import { clientTreeUid } from './client-tree-uid';

describe('clientTreeUid', () => {
  it('is the same on every try', () => {
    // A fixed value on purpose: a new recipe would store waiting repeats twice.
    expect(clientTreeUid('inv_a', 'phone-1')).toBe(clientTreeUid('inv_a', 'phone-1'));
    expect(clientTreeUid('inv_a', 'phone-1')).toBe('tree_eedfddf951c722b5cd46a9af');
  });

  it('differs per tree and per planting record', () => {
    const uid = clientTreeUid('inv_a', 'phone-1');
    expect(clientTreeUid('inv_a', 'phone-2')).not.toBe(uid);
    expect(clientTreeUid('inv_b', 'phone-1')).not.toBe(uid);
  });

  it('gives nothing for app versions that send no id', () => {
    expect(clientTreeUid('inv_a', undefined)).toBeNull();
    expect(clientTreeUid('inv_a', '')).toBeNull();
    expect(clientTreeUid('inv_a', {})).toBeNull();
  });
});
