import { formatLabelled, parseCsv, Transaction } from 'js-bank-statement-core';
import { Match } from '../matching';
import { labelledRows } from './labelled-csv';

const tx = (Payee: string, Amount = '-1.00', type = 'EFTPOS'): Transaction => ({
  Date: '2026/11/10',
  'Tran Type': type,
  Payee,
  Memo: 'Ref, 1',
  Amount,
});

const matches: Match[] = [
  { kind: 'exact', label: { category: 'Food & Dining > Groceries', transfers: '' } },
  { kind: 'near', label: { category: '', transfers: 'ANZ go' } },
  { kind: 'ambiguous' },
  { kind: 'unmatched' },
  { kind: 'unmatched' },
];
const transactions = [
  tx('Mock Store'),
  { ...tx('Mock Transfer'), counterpartyAccount: '00-0000-0000000-01' },
  tx('Mock Shop'),
  tx('Mock Cafe'),
  tx('', '0.42', 'INTEREST'),
];

describe('labelledRows', () => {
  it('writes one row per transaction with Account, Category, Transfers and Counterparty Account', () => {
    const csv = formatLabelled(labelledRows(transactions, matches, 'Mock Account'));
    expect(csv.startsWith('﻿')).toBe(true);
    const parsed = parseCsv(csv);
    expect(parsed.ok && parsed.rows.slice(0, 3)).toEqual([
      [
        'Date',
        'Amount',
        'Payee',
        'Memo',
        'Tran Type',
        'Account',
        'Category',
        'Transfers',
        'Counterparty Account',
      ],
      [
        '2026/11/10',
        '-1.00',
        'Mock Store',
        'Ref, 1',
        'EFTPOS',
        'Mock Account',
        'Food & Dining > Groceries',
        '',
        '',
      ],
      [
        '2026/11/10',
        '-1.00',
        'Mock Transfer',
        'Ref, 1',
        'EFTPOS',
        'Mock Account',
        '',
        'ANZ go',
        '00-0000-0000000-01',
      ],
    ]);
    expect(parsed.ok && parsed.rows[3].slice(5)).toEqual(['Mock Account', '', '', '']);
  });
});
