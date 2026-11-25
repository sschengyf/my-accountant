import { classifyContext } from './classify-context';

const history = {
  accounts: {
    'Mock Company': {
      'mock market': { categories: { Groceries: 3 }, transfers: {} },
      'mock charity': { categories: { Donation: 1 }, transfers: {} },
      'mock old': { categories: { 'Retired Category': 2 }, transfers: {} },
    },
  },
};
const categories = {
  categories: [
    { name: 'Groceries' },
    { name: 'Social > Donation', description: 'Gifts to charity.' },
  ],
  aliases: { Donation: 'Social > Donation' },
};

describe('classifyContext', () => {
  it('gives notes, valid categories and examples under normalised category names', () => {
    expect(
      classifyContext({ account: 'Mock Company', history, categories }, 'Company account.'),
    ).toEqual({
      account: 'Mock Company',
      notes: 'Company account.',
      categories: [
        { name: 'Groceries' },
        { name: 'Social > Donation', description: 'Gifts to charity.' },
      ],
      examples: { Groceries: ['mock market'], 'Social > Donation': ['mock charity'] },
    });
  });

  it('has no examples when history is skipped, and no categories without categories.json', () => {
    expect(classifyContext({ account: 'Mock Company', categories: undefined }, undefined)).toEqual({
      account: 'Mock Company',
      categories: [],
      examples: {},
    });
  });
});
