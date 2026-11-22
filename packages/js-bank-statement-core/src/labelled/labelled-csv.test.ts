import {
  formatLabelled,
  labelledMerchantKey,
  LabelledRow,
  labelledTransaction,
  parseLabelled,
} from './labelled-csv';

const row: LabelledRow = {
  Date: '2026/11/10',
  Amount: '-1.00',
  Payee: 'Mock Store',
  Memo: 'Ref, 1',
  'Tran Type': 'EFTPOS',
  Account: 'Mock Account',
  Category: 'Food & Dining > Groceries',
  Transfers: '',
  'Counterparty Account': '',
};

describe('labelled CSV', () => {
  it('writes a BOM and header and reads the rows back unchanged', () => {
    const text = formatLabelled([row, { ...row, Category: '', Transfers: 'Other Account' }]);
    expect(
      text.startsWith(
        '﻿Date,Amount,Payee,Memo,Tran Type,Account,Category,Transfers,Counterparty Account\n',
      ),
    ).toBe(true);
    expect(parseLabelled(text)).toEqual({
      ok: true,
      rows: [row, { ...row, Category: '', Transfers: 'Other Account' }],
    });
  });

  it('reports missing columns', () => {
    expect(parseLabelled('Date,Amount\n2026/11/10,-1.00')).toEqual({
      ok: false,
      error:
        'Missing columns: Payee, Memo, Tran Type, Account, Category, Transfers, Counterparty Account.',
    });
  });

  it('turns a row back into its transaction and merchant key', () => {
    const kiwibank = { ...row, 'Counterparty Account': '00-0000-0000000-01' };
    expect(labelledTransaction(row)).toEqual({
      Date: '2026/11/10',
      'Tran Type': 'EFTPOS',
      Payee: 'Mock Store',
      Memo: 'Ref, 1',
      Amount: '-1.00',
    });
    expect(labelledTransaction(kiwibank).counterpartyAccount).toBe('00-0000-0000000-01');
    expect(labelledMerchantKey(row)).toBe('mock store');
    expect(labelledMerchantKey(kiwibank)).toBe('mock store 000000000000001');
  });
});
