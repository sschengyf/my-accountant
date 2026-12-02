import { ColumnGetter, readRecords } from '../csv';
import { joinNonEmpty } from './join-non-empty';
import { StatementParser, validated } from './parse-result';

// Convert ANZ date DD/MM/YYYY to YYYY/MM/DD
export function normalizeAnzDate(dateStr: string): string {
  const parts = dateStr.split('/');
  if (parts.length === 3 && parts[0].length === 2) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

type FieldExtractor = (col: ColumnGetter) => { payee: string; memo: string };

const visaExtractor: FieldExtractor = (col) => ({
  payee: col('Code'),
  memo: joinNonEmpty(col('Details'), col('Reference')),
});

// Add a new entry here to handle payee/memo extraction for a specific transaction type.
const fieldExtractors: Record<string, FieldExtractor> = {
  'Visa Purchase': visaExtractor,
  'Visa Refund': visaExtractor,
};

const defaultFieldExtractor: FieldExtractor = (col) => ({
  payee: col('Details'),
  memo: joinNonEmpty(col('Particulars'), col('Code'), col('Reference')),
});

const REQUIRED_COLUMNS = ['Type', 'Details', 'Particulars', 'Code', 'Reference', 'Amount', 'Date'];

export const parseAnz: StatementParser = (text) => {
  const result = readRecords(text, REQUIRED_COLUMNS);
  if (!result.ok) return result;

  return validated(
    result.records.map((col) => {
      const type = col('Type');
      const { payee, memo } = (fieldExtractors[type] ?? defaultFieldExtractor)(col);
      return {
        Date: normalizeAnzDate(col('Date')),
        'Tran Type': type,
        Payee: payee,
        Memo: memo,
        Amount: col('Amount'),
      };
    }),
  );
};
