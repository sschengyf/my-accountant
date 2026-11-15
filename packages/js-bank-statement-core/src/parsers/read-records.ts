import { parseCsv } from './parse-csv';

export type ColumnGetter = (name: string) => string;

export type RecordsResult = { ok: true; records: ColumnGetter[] } | { ok: false; error: string };

// A zip container (xlsx) or any text with NUL bytes is not a CSV statement.
function looksBinary(text: string): boolean {
  return text.startsWith('PK\u0003\u0004') || text.includes('\u0000');
}

// Splits CSV text into header-keyed rows with every value trimmed.
// `findHeaderRow` returns the index of the header row, or -1 when there is none.
export function readRecords(
  text: string,
  requiredColumns: string[],
  findHeaderRow: (rows: string[][]) => number = () => 0,
): RecordsResult {
  if (looksBinary(text)) {
    return { ok: false, error: 'Not a CSV file. Export the bank statement as CSV.' };
  }

  const csv = parseCsv(text);
  if (!csv.ok) return csv;

  const rows = csv.rows;
  const headerIndex = findHeaderRow(rows);
  if (headerIndex < 0 || headerIndex >= rows.length) {
    return { ok: false, error: 'Header row not found.' };
  }

  const header = rows[headerIndex].map((name) => name.trim());
  const missing = requiredColumns.filter((name) => !header.includes(name));
  if (missing.length > 0) {
    return { ok: false, error: `Missing columns: ${missing.join(', ')}.` };
  }

  const records = rows
    .slice(headerIndex + 1)
    .filter((cells) => cells.some((cell) => cell.trim() !== ''))
    .map((cells): ColumnGetter => {
      return (name) => cells[header.indexOf(name)]?.trim() ?? '';
    });
  return { ok: true, records };
}

export const joinNonEmpty = (...fields: string[]): string => fields.filter(Boolean).join(' ');
