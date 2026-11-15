import { readRecords } from './read-records';

describe('readRecords', () => {
  it('trims values and reads them by column name', () => {
    const result = readRecords('A,B\n  x  , y ', ['A', 'B']);
    expect(result.ok && [result.records[0]('A'), result.records[0]('B')]).toEqual(['x', 'y']);
  });

  it('returns an empty string for a missing cell', () => {
    const result = readRecords('A,B\nx', ['A']);
    expect(result.ok && result.records[0]('B')).toBe('');
  });

  it('skips rows whose cells are all empty', () => {
    const result = readRecords('A,B\n , \nx,y', ['A']);
    expect(result.ok && result.records).toHaveLength(1);
  });

  it('rejects an xlsx file', () => {
    expect(readRecords('PK\u0003\u0004\u0014\u0000rest', ['A'])).toEqual({
      ok: false,
      error: 'Not a CSV file. Export the bank statement as CSV.',
    });
  });

  it('reports missing columns', () => {
    expect(readRecords('A\nx', ['A', 'B', 'C'])).toEqual({
      ok: false,
      error: 'Missing columns: B, C.',
    });
  });

  it('reports a missing header row', () => {
    expect(readRecords('A\nx', ['A'], () => -1)).toEqual({
      ok: false,
      error: 'Header row not found.',
    });
  });
});
