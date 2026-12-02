import { lookupHistory } from './lookup-history';

const history = {
  accounts: {
    'Mock Everyday': {
      'mock store': { categories: { Groceries: 4, Dining: 1 }, transfers: {} },
      'mock cafe': { categories: { Dining: 3, 'Company cost': 2 }, transfers: {} },
      transfer: { categories: {}, transfers: { 'Mock Savings': 9, 'Mock Broker': 1 } },
      'mock pay': { categories: {}, transfers: { 'Mock Savings': 1, 'Mock Broker': 1 } },
      'mock mixed': { categories: { Groceries: 1 }, transfers: { 'Mock Savings': 1 } },
      'mock tie': { categories: { B: 1, A: 1 }, transfers: {} },
      'mock split': {
        categories: { Groceries: 4 },
        transfers: { 'Mock Savings': 3, 'Mock Broker': 3 },
      },
      'mock empty': { categories: {}, transfers: {} },
      'mock bank 000000000000001': { categories: { Mortgage: 3 }, transfers: {} },
      'mock bank 000000000000002': { categories: {}, transfers: { 'Mock Savings': 2 } },
    },
  },
};

const look = (Payee: string, threshold = 0.8, account = 'Mock Everyday') =>
  lookupHistory(history, account, { Payee }, threshold);

describe('lookupHistory', () => {
  it('uses the merchant key of the payee', () => {
    expect(look('MOCK STORE 1234')).toEqual({
      kind: 'category',
      category: 'Groceries',
      share: 0.8,
      count: 5,
    });
  });

  it('tells merchants with the same payee apart by counterparty account', () => {
    const lookFrom = (counterpartyAccount: string) =>
      lookupHistory(history, 'Mock Everyday', { Payee: 'Mock Bank', counterpartyAccount }, 0.8);
    expect(lookFrom('00-0000-0000000-01')).toMatchObject({
      kind: 'category',
      category: 'Mortgage',
    });
    expect(lookFrom('00-0000-0000000-02')).toMatchObject({
      kind: 'transfer',
      account: 'Mock Savings',
    });
    expect(lookFrom('00-0000-0000000-03')).toEqual({ kind: 'miss' });
  });

  it('returns a transfer when one account reaches the threshold', () => {
    expect(look('Transfer')).toEqual({
      kind: 'transfer',
      account: 'Mock Savings',
      share: 0.9,
      count: 10,
      rows: 9,
    });
  });

  it('flags transfers to different accounts', () => {
    expect(look('Mock Pay')).toEqual({
      kind: 'transfer-mixed',
      accounts: ['Mock Broker', 'Mock Savings'],
    });
  });

  it('flags transfers to different accounts when they are more than half the rows', () => {
    expect(look('Mock Split')).toEqual({
      kind: 'transfer-mixed',
      accounts: ['Mock Broker', 'Mock Savings'],
    });
  });

  it('misses an entry with no counts instead of throwing', () => {
    expect(look('Mock Empty')).toEqual({ kind: 'miss' });
  });

  it('never finds properties every object inherits', () => {
    expect(look('Constructor')).toEqual({ kind: 'miss' });
    expect(look('toString')).toEqual({ kind: 'miss' });
    expect(look('Mock Store', 0.8, 'constructor')).toEqual({ kind: 'miss' });
  });

  it('suggests the most frequent category when no label reaches the threshold', () => {
    expect(look('Mock Cafe')).toEqual({ kind: 'mixed', category: 'Dining', share: 0.6 });
    expect(look('Mock Cafe', 0.6)).toMatchObject({ kind: 'category', category: 'Dining' });
  });

  it('counts transfers and categories together for the share', () => {
    expect(look('Mock Mixed')).toEqual({ kind: 'mixed', category: 'Groceries', share: 0.5 });
    expect(look('Mock Mixed', 0.5)).toMatchObject({ kind: 'transfer', account: 'Mock Savings' });
  });

  it('breaks ties in code-unit order', () => {
    expect(look('Mock Tie')).toEqual({ kind: 'mixed', category: 'A', share: 0.5 });
  });

  it('misses an unseen merchant, an unknown account and an empty merchant key', () => {
    expect(look('Mock Unknown')).toEqual({ kind: 'miss' });
    expect(look('Mock Store', 0.8, 'Mock Other')).toEqual({ kind: 'miss' });
    expect(look('1234')).toEqual({ kind: 'miss' });
  });
});
