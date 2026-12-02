import { LabelledRow } from 'js-bank-statement-core';

// Made-up labelled rows for eval tests.
export const labelledRow = (overrides: Partial<LabelledRow> = {}): LabelledRow => ({
  Date: '2026/11/10',
  Amount: '-1.00',
  Payee: 'Mock Store',
  Memo: '',
  'Tran Type': 'EFTPOS',
  Account: 'Mock Account',
  Category: 'Groceries',
  Transfers: '',
  'Counterparty Account': '',
  ...overrides,
});
