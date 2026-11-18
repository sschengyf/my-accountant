const NEEDS_QUOTES = /[",\r\n]|^\s|\s$/;

const formatField = (field: string): string =>
  NEEDS_QUOTES.test(field) ? `"${field.replace(/"/g, '""')}"` : field;

// RFC 4180 CSV that parseCsv reads back unchanged. Ends with a newline.
export function formatCsv(rows: string[][]): string {
  return rows.map((row) => row.map(formatField).join(',') + '\n').join('');
}
