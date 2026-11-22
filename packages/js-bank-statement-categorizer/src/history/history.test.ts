import { historyStats, parseHistory } from './history';

const valid = {
  version: 1,
  accounts: { 'Mock Everyday': { 'mock store': { categories: { Groceries: 2 }, transfers: {} } } },
};

describe('parseHistory', () => {
  it('accepts a valid file', () => {
    expect(parseHistory(valid)).toEqual({ ok: true, value: valid });
  });

  it.each([
    [{ ...valid, version: 2 }, 'expected version 1; run build-history again'],
    [{ version: 1, accounts: [] }, '"accounts" must be an object'],
    [
      {
        version: 1,
        accounts: {
          'Mock Everyday': { 'mock store': { categories: { Groceries: 0 }, transfers: {} } },
        },
      },
      'entries for "Mock Everyday" are malformed',
    ],
    [
      { version: 1, accounts: { 'Mock Everyday': { 'mock store': { categories: {} } } } },
      'entries for "Mock Everyday" are malformed',
    ],
    [
      {
        version: 1,
        accounts: { 'Mock Everyday': { 'mock store': { categories: {}, transfers: {} } } },
      },
      'entries for "Mock Everyday" are malformed',
    ],
  ])('rejects %j', (json, error) => {
    expect(parseHistory(json)).toEqual({ ok: false, error });
  });
});

describe('historyStats', () => {
  it('counts accounts, merchant keys and rows', () => {
    expect(
      historyStats({
        version: 1,
        accounts: {
          A: { x: { categories: { Groceries: 2 }, transfers: { B: 1 } } },
          B: {
            y: { categories: {}, transfers: { A: 3 } },
            z: { categories: { Fuel: 1 }, transfers: {} },
          },
        },
      }),
    ).toEqual({ accounts: 2, merchants: 3, rows: 7 });
  });
});
