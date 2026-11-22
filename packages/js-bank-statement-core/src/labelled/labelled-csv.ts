import { formatCsv, readRecords } from '../csv';
import { merchantKey } from '../payee';
import { Transaction } from '../transaction';

// The labelled CSV that the labeller writes and that evaluation and training read.
export const LABELLED_COLUMNS = [
  'Date',
  'Amount',
  'Payee',
  'Memo',
  'Tran Type',
  'Account',
  'Category',
  'Transfers',
  'Counterparty Account', // empty when the bank gives none
] as const;

export type LabelledRow = Record<(typeof LABELLED_COLUMNS)[number], string>;

export type LabelledResult = { ok: true; rows: LabelledRow[] } | { ok: false; error: string };

// Starts with a BOM so spreadsheet apps read it as UTF-8.
export function formatLabelled(rows: LabelledRow[]): string {
  const cells = rows.map((row) => LABELLED_COLUMNS.map((column) => row[column]));
  return '﻿' + formatCsv([[...LABELLED_COLUMNS], ...cells]);
}

export function parseLabelled(text: string): LabelledResult {
  const result = readRecords(text, [...LABELLED_COLUMNS]);
  if (!result.ok) return result;
  const rows = result.records.map(
    (col) =>
      Object.fromEntries(LABELLED_COLUMNS.map((column) => [column, col(column)])) as LabelledRow,
  );
  return { ok: true, rows };
}

// The statement transaction a labelled row was written from.
export const labelledTransaction = (row: LabelledRow): Transaction => ({
  Date: row.Date,
  'Tran Type': row['Tran Type'],
  Payee: row.Payee,
  Memo: row.Memo,
  Amount: row.Amount,
  ...(row['Counterparty Account'] ? { counterpartyAccount: row['Counterparty Account'] } : {}),
});

export const labelledMerchantKey = (row: Pick<LabelledRow, 'Payee' | 'Counterparty Account'>) =>
  merchantKey({ Payee: row.Payee, counterpartyAccount: row['Counterparty Account'] });
