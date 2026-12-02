import { labelledRow } from '../../test/fixtures/labelled-row';
import { buildHistory } from './build-history';

describe('buildHistory', () => {
  it('counts categories and transfers per account and merchant key', () => {
    const history = buildHistory([
      labelledRow({ Payee: 'Mock Store 123', Category: 'Groceries' }),
      labelledRow({ Payee: 'MOCK STORE 456', Category: 'Groceries' }),
      labelledRow({ Payee: 'Mock Store', Category: 'Dining' }),
      labelledRow({ Payee: 'Transfer', Category: '', Transfers: 'Mock Savings' }),
      labelledRow({ Account: 'Mock Savings', Payee: 'Mock Store', Category: 'Fuel' }),
    ]);
    expect(history).toEqual({
      version: 1,
      accounts: {
        'Mock Account': {
          'mock store': { categories: { Dining: 1, Groceries: 2 }, transfers: {} },
          transfer: { categories: {}, transfers: { 'Mock Savings': 1 } },
        },
        'Mock Savings': { 'mock store': { categories: { Fuel: 1 }, transfers: {} } },
      },
    });
  });

  it('keys rows with a counterparty account by payee and account digits', () => {
    const history = buildHistory([
      labelledRow({ Payee: 'Mock Bank', 'Counterparty Account': '00-0000-0000000-01' }),
      labelledRow({ Payee: '1234', 'Counterparty Account': '00-0000-0000000-02' }),
    ]);
    expect(Object.keys(history.accounts['Mock Account'])).toEqual([
      '000000000000002',
      'mock bank 000000000000001',
    ]);
  });

  it('stores merchant keys that are names of object properties as ordinary keys', () => {
    const history = buildHistory([
      labelledRow({ Payee: 'Constructor' }),
      labelledRow({ Payee: '__proto__' }),
    ]);
    const byKey = history.accounts['Mock Account'];
    expect(Object.keys(byKey)).toEqual(['__proto__', 'constructor']);
    expect(JSON.parse(JSON.stringify(history)).accounts['Mock Account'].constructor).toEqual({
      categories: { Groceries: 1 },
      transfers: {},
    });
  });

  it('skips rows whose merchant key is empty', () => {
    expect(buildHistory([labelledRow({ Payee: '1234' })])).toEqual({ version: 1, accounts: {} });
  });

  it('writes keys in code-unit order whatever the input order', () => {
    const rows = [
      labelledRow({ Account: 'B', Payee: 'z', Category: 'Y' }),
      labelledRow({ Account: 'A', Payee: 'y', Category: 'X' }),
      labelledRow({ Account: 'A', Payee: 'x', Category: 'W' }),
    ];
    const json = JSON.stringify(buildHistory(rows));
    expect(JSON.stringify(buildHistory([...rows].reverse()))).toBe(json);
    expect(json.indexOf('"A"')).toBeLessThan(json.indexOf('"B"'));
  });
});
