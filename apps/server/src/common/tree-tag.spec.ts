import { resolveTreeTagChange } from './tree-tag';

/** `rows` are what each select answers, in order: the tree itself, then any holder of the tag. */
function makeTx(...rows: any[][]) {
  const limit = jest.fn(() => Promise.resolve(rows.shift() ?? []));
  const chain: any = { from: () => chain, innerJoin: () => chain, where: () => chain, limit };
  return { execute: jest.fn(() => Promise.resolve()), select: jest.fn(() => chain) };
}

describe('resolveTreeTagChange', () => {
  it('does nothing when the tag was not sent', async () => {
    const tx = makeTx();
    expect(await resolveTreeTagChange(tx, 1, 1, undefined)).toBeNull();
    expect(tx.select).not.toHaveBeenCalled();
  });

  it('ignores the same tag, without a duplicate check', async () => {
    const tx = makeTx([{ tag: 'T-1' }], [{ hid: 'OTHER' }]);
    expect(await resolveTreeTagChange(tx, 1, 1, ' T-1 ')).toBeNull();
    expect(tx.select).toHaveBeenCalledTimes(1);
  });

  it('returns the old and new tag', async () => {
    expect(await resolveTreeTagChange(makeTx([{ tag: 'T-1' }], []), 1, 1, ' T-2 ')).toEqual({
      previousTag: 'T-1',
      newTag: 'T-2',
    });
  });

  it('handles a first tag and a removed one', async () => {
    expect(await resolveTreeTagChange(makeTx([{ tag: null }], []), 1, 1, 'T-2')).toEqual({ previousTag: null, newTag: 'T-2' });
    expect(await resolveTreeTagChange(makeTx([{ tag: 'T-1' }]), 1, 1, '')).toEqual({ previousTag: 'T-1', newTag: null });
  });

  it('refuses a tag another tree has', async () => {
    await expect(resolveTreeTagChange(makeTx([{ tag: 'T-1' }], [{ hid: 'ABC123' }]), 1, 1, 'T-2')).rejects.toMatchObject({
      status: 409,
      response: { code: 'tree_tag_in_use' },
    });
  });

  it('refuses a tag that is not text', async () => {
    await expect(resolveTreeTagChange(makeTx(), 1, 1, 42)).rejects.toMatchObject({ status: 400 });
  });
});
