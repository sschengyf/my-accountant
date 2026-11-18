import { formatLabelled, LabelledRow, parseLabelled } from './labelled-csv';

const row: LabelledRow = {
  Date: '2026/11/10',
  Amount: '-1.00',
  Payee: 'Mock Store',
  Memo: 'Ref, 1',
  'Tran Type': 'EFTPOS',
  Account: 'Mock Account',
  Category: 'Food & Dining > Groceries',
  Transfers: '',
};

describe('labelled CSV', () => {
  it('writes a BOM and header and reads the rows back unchanged', () => {
    const text = formatLabelled([row, { ...row, Category: '', Transfers: 'Other Account' }]);
    expect(text.startsWith('﻿Date,Amount,Payee,Memo,Tran Type,Account,Category,Transfers\n')).toBe(
      true,
    );
    expect(parseLabelled(text)).toEqual({
      ok: true,
      rows: [row, { ...row, Category: '', Transfers: 'Other Account' }],
    });
  });

  it('reports missing columns', () => {
    expect(parseLabelled('Date,Amount\n2026/11/10,-1.00')).toEqual({
      ok: false,
      error: 'Missing columns: Payee, Memo, Tran Type, Account, Category, Transfers.',
    });
  });
});
