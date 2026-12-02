import { merchantExamples } from './merchant-examples';

const entry = (categories: Record<string, number>, transfers: Record<string, number> = {}) => ({
  categories,
  transfers,
});

describe('merchantExamples', () => {
  const history = {
    accounts: {
      'Mock Everyday': {
        'mock market': entry({ Groceries: 5 }),
        'mock grocer': entry({ Groceries: 2, 'Dining Out': 1 }),
        'mock deli': entry({ Groceries: 2 }),
        'mock bakery': entry({ Groceries: 1 }),
        'mock landlord 380000000000300': entry({ Rent: 3 }),
        'mock landlord 380000000000400': entry({ Rent: 2 }),
        'mock savings 380000000000200': entry({}, { 'Mock Savings': 4 }),
        '380000000000500': entry({ Rent: 9 }),
      },
      'Mock Company': { 'mock cafe': entry({ 'Dining Out': 1 }) },
    },
  };

  it('gives the most booked merchants per category, without counterparty digits', () => {
    expect(merchantExamples(history, 'Mock Everyday', 3)).toEqual({
      Groceries: ['mock market', 'mock deli', 'mock grocer'],
      'Dining Out': ['mock grocer'],
      Rent: ['mock landlord'],
    });
  });

  it('is empty for an account without history', () => {
    expect(merchantExamples(history, 'Mock Unknown', 3)).toEqual({});
  });
});
