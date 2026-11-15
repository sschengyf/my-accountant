import { readRecords } from './read-records';
import { StatementParser, validated } from './parse-result';

// ASB exports a few metadata lines first; the header follows the "Ledger Balance" line.
function findHeaderRow(rows: string[][]): number {
  const ledgerBalanceIndex = rows.findIndex((row) => row[0]?.startsWith('Ledger Balance'));
  return ledgerBalanceIndex < 0 ? -1 : ledgerBalanceIndex + 1;
}

const REQUIRED_COLUMNS = ['Date', 'Tran Type', 'Payee', 'Memo', 'Amount'];

export const parseAsb: StatementParser = (text) => {
  const result = readRecords(text, REQUIRED_COLUMNS, findHeaderRow);
  if (!result.ok) return result;

  return validated(
    result.records.map((col) => ({
      Date: col('Date'),
      'Tran Type': col('Tran Type'),
      Payee: col('Payee'),
      Memo: col('Memo'),
      Amount: col('Amount'),
    })),
  );
};
