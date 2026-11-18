import { formatCsv, Transaction } from 'js-bank-statement-core';
import { Match } from '../matching';

export const LABELLED_COLUMNS = [
  'Date',
  'Amount',
  'Payee',
  'Memo',
  'Tran Type',
  'Account',
  'Category',
  'Transfers',
] as const;

// One row per statement transaction; Category and Transfers stay empty unless matched.
export function labelledCsv(
  transactions: Transaction[],
  matches: Match[],
  account: string,
): string {
  const rows = transactions.map((tx, i) => {
    const match = matches[i];
    const label = 'label' in match ? match.label : { category: '', transfers: '' };
    return [
      tx.Date,
      tx.Amount,
      tx.Payee,
      tx.Memo,
      tx['Tran Type'],
      account,
      label.category,
      label.transfers,
    ];
  });
  return '﻿' + formatCsv([[...LABELLED_COLUMNS], ...rows]);
}
