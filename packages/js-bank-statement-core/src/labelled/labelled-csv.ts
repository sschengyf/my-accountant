import { formatCsv, readRecords } from '../csv';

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
