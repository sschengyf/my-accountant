import { labelledMerchantKey } from 'js-bank-statement-core';
import { labelledRow } from '../../test/fixtures/labelled-row';
import { splitByMerchant, testMerchants } from './merchant-split';

const rows = Array.from({ length: 40 }, (_, i) =>
  labelledRow({ Payee: `Mock Merchant ${String.fromCharCode(65 + (i % 20))} ${i}` }),
);

describe('merchant split', () => {
  it('holds out a quarter of merchants and never puts one merchant in both sets', () => {
    const keys = testMerchants(rows);
    expect(keys.size).toBe(5); // 20 merchants once digits are removed
    const { train, test } = splitByMerchant(rows, keys);
    expect(train.length + test.length).toBe(40);
    const trainKeys = new Set(train.map(labelledMerchantKey));
    expect(test.some((row) => trainKeys.has(labelledMerchantKey(row)))).toBe(false);
    expect(test).toHaveLength(10);
  });

  it('gives the same split for the same seed, whatever the row order', () => {
    expect([...testMerchants(rows, 7)].sort()).toEqual(
      [...testMerchants(rows.slice().reverse(), 7)].sort(),
    );
    expect([...testMerchants(rows, 7)].sort()).not.toEqual([...testMerchants(rows, 8)].sort());
  });
});
