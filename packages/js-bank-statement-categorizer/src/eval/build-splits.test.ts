import { labelledRow } from '../../test/fixtures/labelled-row';
import { buildSplits } from './build-splits';

const config = { categories: [{ name: 'Groceries' }], aliases: {} };

describe('buildSplits', () => {
  it('uses one cutoff for all banks and keeps transfers out of the merchant split', () => {
    const result = buildSplits(
      [
        {
          bank: 'asb',
          rows: [labelledRow({ Date: '2026/11/06' }), labelledRow({ Date: '2026/01/01' })],
        },
        {
          bank: 'anz',
          rows: [
            labelledRow({ Date: '2026/10/01' }),
            labelledRow({ Date: '2026/10/02', Category: '', Transfers: 'Other Account' }),
          ],
        },
      ],
      config,
    );
    if (!result.ok) throw new Error(result.error);
    expect(result.info).toEqual(expect.objectContaining({ cutoff: '2026/09/06', merchants: 1 }));
    const sizes = result.splits.map(({ split, bank, train, test }) => [
      split,
      bank,
      train.length,
      test.length,
    ]);
    expect(sizes).toEqual([
      ['time', 'anz', 0, 2],
      ['merchant', 'anz', expect.any(Number), expect.any(Number)],
      ['time', 'asb', 1, 1],
      ['merchant', 'asb', expect.any(Number), expect.any(Number)],
    ]);
    const anzMerchant = result.splits[1];
    expect(anzMerchant.train.length + anzMerchant.test.length).toBe(1);
  });

  it('passes on a category error', () => {
    const result = buildSplits(
      [{ bank: 'asb', rows: [labelledRow({ Category: 'Unknown' })] }],
      config,
    );
    expect(result).toEqual({ ok: false, error: 'Categories not in categories.json: Unknown.' });
  });
});
