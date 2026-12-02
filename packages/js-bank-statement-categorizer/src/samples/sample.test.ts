import { labelledRow } from '../../test/fixtures/labelled-row';
import { toSamples } from './sample';

const config = {
  categories: [{ name: 'Social > Donation' }, { name: 'Groceries' }],
  aliases: { Donation: 'Social > Donation' },
};

describe('toSamples', () => {
  it('keeps labelled rows only and fully normalises categories', () => {
    const result = toSamples(
      [
        labelledRow({ Category: 'Donation' }),
        labelledRow({ Category: '', Transfers: 'Other Account' }),
        labelledRow({ Category: '' }),
        labelledRow({ Category: ' Groceries ' }),
      ],
      config,
    );
    expect(result.ok && result.samples.map((s) => [s.Category, s.Transfers])).toEqual([
      ['Social > Donation', ''],
      ['', 'Other Account'],
      ['Groceries', ''],
    ]);
  });

  it('clears the category of a transfer', () => {
    const result = toSamples(
      [labelledRow({ Category: 'Unknown', Transfers: 'Other Account' })],
      config,
    );
    expect(result.ok && result.samples.map((s) => [s.Category, s.Transfers])).toEqual([
      ['', 'Other Account'],
    ]);
  });

  it('fails listing every category missing from categories.json', () => {
    const rows = ['B', 'A', 'B'].map((Category) => labelledRow({ Category }));
    expect(toSamples(rows, config)).toEqual({
      ok: false,
      error: 'Categories not in categories.json: A, B.',
    });
  });
});
