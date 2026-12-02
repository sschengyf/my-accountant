import { Transaction } from 'js-bank-statement-core';

// A made-up statement transaction for tests.
export const transaction = (overrides: Partial<Transaction> = {}): Transaction => ({
  Date: '2026/11/10',
  'Tran Type': 'EFTPOS',
  Payee: 'Mock Store',
  Memo: '',
  Amount: '-1.00',
  ...overrides,
});
