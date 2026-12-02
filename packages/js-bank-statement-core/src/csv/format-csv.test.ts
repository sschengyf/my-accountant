import { formatCsv } from './format-csv';
import { parseCsv } from './parse-csv';

describe('formatCsv', () => {
  it('writes plain fields as they are', () => {
    expect(
      formatCsv([
        ['Date', 'Amount'],
        ['2026/04/09', '-10.00'],
      ]),
    ).toBe('Date,Amount\n2026/04/09,-10.00\n');
  });

  it('quotes fields with commas, quotes, line breaks or edge spaces', () => {
    expect(formatCsv([['Mock, Store', 'Joe 12" Pizza', 'a\nb', ' padded']])).toBe(
      '"Mock, Store","Joe 12"" Pizza","a\nb"," padded"\n',
    );
  });

  it('round-trips through parseCsv', () => {
    const rows = [
      ['Payee', 'Memo', 'Category'],
      ['Mock "Store"', 'Ref, 1', 'Food & Dining > Groceries'],
      ['', 'x', ''],
    ];
    expect(parseCsv(formatCsv(rows))).toEqual({ ok: true, rows });
  });
});
