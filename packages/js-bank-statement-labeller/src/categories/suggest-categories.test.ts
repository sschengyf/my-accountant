import { parseCategoriesConfig } from 'js-bank-statement-core';
import { suggestCategories } from './suggest-categories';

const row = (category: string, transfers = '') => ({ category, transfers });

describe('suggestCategories', () => {
  it('lists categories used outside transfers, sorted, with Interest added', () => {
    const suggestion = suggestCategories([
      row('Shopping'),
      row('Food & Dining > Groceries'),
      row('Shopping'),
      row('', 'ANZ go'),
      row(''),
    ]);
    expect(suggestion).toEqual({
      config: {
        categories: [
          { name: 'Food & Dining > Groceries' },
          { name: 'Interest' },
          { name: 'Shopping' },
        ],
        aliases: {},
      },
      counts: { 'Food & Dining > Groceries': 1, Shopping: 2 },
    });
  });

  it('does not add Interest twice', () => {
    const { config } = suggestCategories([row('Interest')]);
    expect(config.categories).toEqual([{ name: 'Interest' }]);
  });

  it('produces a valid categories config', () => {
    const { config } = suggestCategories([row('A > B'), row('C')]);
    expect(parseCategoriesConfig(config)).toEqual({ ok: true, config });
  });
});
