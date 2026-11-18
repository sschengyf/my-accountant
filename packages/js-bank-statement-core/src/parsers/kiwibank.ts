import { readRecords } from '../csv';
import { joinNonEmpty } from './join-non-empty';
import { StatementParser, validated } from './parse-result';

// Convert Kiwibank date YYYY-MM-DD to YYYY/MM/DD
export function normalizeKiwibankDate(dateStr: string): string {
  return dateStr.replace(/-/g, '/');
}

const REQUIRED_COLUMNS = [
  'Effective Date',
  'Description',
  'Transaction Code',
  'Particulars',
  'Code',
  'Reference',
  'Other Party Name',
  'Other Party Account Number',
  'Amount',
];

export const parseKiwibank: StatementParser = (text) => {
  const result = readRecords(text, REQUIRED_COLUMNS);
  if (!result.ok) return result;

  return validated(
    result.records.map((col) => {
      const counterpartyAccount = col('Other Party Account Number');
      return {
        Date: normalizeKiwibankDate(col('Effective Date')),
        'Tran Type': col('Transaction Code'),
        Payee: col('Other Party Name') || col('Description'),
        Memo: joinNonEmpty(col('Description'), col('Particulars'), col('Code'), col('Reference')),
        Amount: col('Amount'),
        ...(counterpartyAccount ? { counterpartyAccount } : {}),
      };
    }),
  );
};
