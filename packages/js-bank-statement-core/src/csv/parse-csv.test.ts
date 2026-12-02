import { parseCsv } from './parse-csv';

const rowsOf = (text: string) => {
  const result = parseCsv(text);
  if (!result.ok) throw new Error(result.error);
  return result.rows;
};

describe('parseCsv', () => {
  it('splits plain fields', () => {
    expect(rowsOf('a,b,c\n1,2,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('keeps commas inside quoted fields', () => {
    expect(rowsOf('"Mock, Store",-1.00')).toEqual([['Mock, Store', '-1.00']]);
  });

  it('unescapes doubled quotes inside quoted fields', () => {
    expect(rowsOf('"Mock ""Quoted"" Store",x')).toEqual([['Mock "Quoted" Store', 'x']]);
  });

  it('keeps line breaks inside quoted fields', () => {
    expect(rowsOf('"line 1\nline 2",x\ny,z')).toEqual([
      ['line 1\nline 2', 'x'],
      ['y', 'z'],
    ]);
  });

  it('handles CRLF line endings', () => {
    expect(rowsOf('a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('strips a leading BOM', () => {
    expect(rowsOf('﻿Date,Amount\n2026/01/01,1')[0]).toEqual(['Date', 'Amount']);
  });

  it('drops blank lines but keeps empty fields', () => {
    expect(rowsOf('a,b\n\n,\n1,')).toEqual([
      ['a', 'b'],
      ['', ''],
      ['1', ''],
    ]);
  });

  it('keeps leading zeros and date-like text as written', () => {
    expect(rowsOf('000042581725,09/04/2026,1e5')).toEqual([['000042581725', '09/04/2026', '1e5']]);
  });

  it('treats a quote inside an unquoted field as literal text', () => {
    expect(rowsOf('Joe 12" Pizza,-1.00\nnext,-2.00')).toEqual([
      ['Joe 12" Pizza', '-1.00'],
      ['next', '-2.00'],
    ]);
  });

  it('reports an unterminated quoted field', () => {
    expect(parseCsv('a,b\n"open,-1.00\nnext,-2.00')).toEqual({
      ok: false,
      error: 'Unterminated quoted field starting at line 2.',
    });
  });

  it('returns no rows for empty input', () => {
    expect(rowsOf('')).toEqual([]);
  });
});
