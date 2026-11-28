import { amountToCents, formatCategory, readRecords } from 'js-bank-statement-core';

// One transaction row of a MoneyWiz export. `Description` is not read: MoneyWiz fills an empty
// one with the displayed title, so it is not user-written (see AGENTS.md).
export type LedgerRow = {
  account: string;
  date: string; // YYYY/MM/DD
  cents: number;
  category: string; // formatted
  transfers: string; // the other account of a transfer, or empty
};

// A row with neither a category nor a transfer account is a manual balance adjustment (made in
// place of recording interest). It is not a label, so matching skips it.
export const isUnlabelled = (row: Pick<LedgerRow, 'category' | 'transfers'>) =>
  row.category === '' && row.transfers === '';

// A row that cannot be read fails only its own account; the export also holds accounts
// that are never labelled. `kind` tells a wrong date format (the export settings) from an
// unreadable amount.
export type InvalidLedgerRow = { account: string; kind: 'date' | 'amount'; error: string };

export type LedgerResult =
  | { ok: true; rows: LedgerRow[]; invalidRows: InvalidLedgerRow[] }
  | { ok: false; error: string };

const REQUIRED_COLUMNS = ['Name', 'Account', 'Transfers', 'Category', 'Date', 'Amount'];
const DATE_PATTERN = /^\d{4}\/\d{2}\/\d{2}$/;

// The export starts with a `sep=,` line before the header.
const findHeaderRow = (rows: string[][]) => (rows[0]?.[0]?.startsWith('sep=') ? 1 : 0);

// Parses a MoneyWiz export of all accounts (dates exported as YYYY/MM/DD).
// Account summary rows (non-empty `Name`) are skipped. Errors name the row number only.
export function parseLedger(text: string): LedgerResult {
  const result = readRecords(text, REQUIRED_COLUMNS, findHeaderRow);
  if (!result.ok) return { ok: false, error: `MoneyWiz export: ${result.error}` };

  const rows: LedgerRow[] = [];
  const invalidRows: InvalidLedgerRow[] = [];
  for (const [index, col] of result.records.entries()) {
    if (col('Name')) continue;
    const cents = amountToCents(col('Amount'));
    const invalid = (kind: InvalidLedgerRow['kind'], problem: string) =>
      invalidRows.push({
        account: col('Account'),
        kind,
        error: `MoneyWiz export row ${index + 1}: ${problem}.`,
      });
    if (!DATE_PATTERN.test(col('Date'))) {
      invalid('date', 'date is not YYYY/MM/DD');
      continue;
    }
    if (cents === undefined) {
      invalid('amount', 'unrecognised amount');
      continue;
    }
    rows.push({
      account: col('Account'),
      date: col('Date'),
      cents,
      category: formatCategory(col('Category')),
      transfers: col('Transfers'),
    });
  }
  return { ok: true, rows, invalidRows };
}
