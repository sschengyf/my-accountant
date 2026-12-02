import { parseCsv, readRecords } from '../csv';
import { normalizeAccountNumber } from '../transaction';

export type StatementAccountResult =
  | { ok: true; accountNumbers: string[] }
  | { ok: false; error: string };

const ASB_ACCOUNT_LINE = /^Bank (\d+); Branch (\d+); Account ([\d-]+)/;
// An NZ account number at the start: bank 2, branch 4, account 7 or 8, suffix 2 or 3 digits.
const FILE_NAME_ACCOUNT = /^\d{2}[- ]?\d{4}[- ]?\d{7,8}[- ]?\d{2,3}(?!\d)/;

// ASB writes `Bank 00; Branch 0000; Account 0000000-00 (name)` in the lines above the header.
function asbAccount(text: string): string[] {
  const csv = parseCsv(text);
  if (!csv.ok) return [];
  const match = csv.rows.map((row) => ASB_ACCOUNT_LINE.exec(row[0] ?? '')).find(Boolean);
  return match ? [`${match[1]}-${match[2]}-${match[3]}`] : [];
}

// Kiwibank writes the account in an `Account number` column on every row. Empty cells are
// skipped and the same account written with another suffix counts once.
function kiwibankAccount(text: string): StatementAccountResult {
  const result = readRecords(text, ['Account number']);
  if (!result.ok) return { ok: true, accountNumbers: [] };
  const numbers = result.records.map((col) => col('Account number')).filter((n) => n !== '');
  if (new Set(numbers.map(normalizeAccountNumber)).size > 1) {
    return { ok: false, error: 'The Account number column has more than one account.' };
  }
  return { ok: true, accountNumbers: numbers.slice(0, 1) };
}

// ANZ and Kiwibank name the exported file after the account: `<account>_...csv`.
function fileNameAccount(fileName: string): string[] {
  const base = fileName.split(/[\\/]/).pop() ?? '';
  const match = FILE_NAME_ACCOUNT.exec(base);
  return match ? [match[0]] : [];
}

// Every account number a statement names: ASB's metadata line, Kiwibank's Account number column
// and the bank's original file name. ANZ statements name it only in the file name. The caller
// decides which of these is a known account.
export function statementAccountNumbers(text: string, fileName: string): StatementAccountResult {
  const kiwibank = kiwibankAccount(text);
  if (!kiwibank.ok) return kiwibank;
  return {
    ok: true,
    accountNumbers: [...asbAccount(text), ...kiwibank.accountNumbers, ...fileNameAccount(fileName)],
  };
}
