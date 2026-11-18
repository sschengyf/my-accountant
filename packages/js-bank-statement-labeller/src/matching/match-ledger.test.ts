import { Transaction } from 'js-bank-statement-core';
import { LedgerEntry, matchLedger } from './match-ledger';

const tx = (Date: string, Amount: string): Transaction => ({
  Date,
  'Tran Type': 'EFTPOS',
  Payee: 'Mock Store',
  Memo: '',
  Amount,
});

const entry = (
  date: string,
  cents: number,
  category = 'Groceries',
  transfers = '',
): LedgerEntry => ({
  date,
  cents,
  category,
  transfers,
});

describe('matchLedger', () => {
  it('matches the same date and amount, comparing amounts in cents', () => {
    const result = matchLedger([tx('2026/11/10', '- 11.00')], [entry('2026/11/10', -1100)]);
    expect(result).toEqual({
      matches: [{ kind: 'exact', label: { category: 'Groceries', transfers: '' } }],
      unusedLedgerRows: 0,
    });
  });

  it('uses each ledger row once, so identical rows match one to one', () => {
    const result = matchLedger(
      [tx('2026/11/11', '-5.00'), tx('2026/11/11', '-5.00'), tx('2026/11/11', '-5.00')],
      [entry('2026/11/11', -500, 'Coffee'), entry('2026/11/11', -500, 'Coffee')],
    );
    expect(result.matches.map((m) => m.kind)).toEqual(['exact', 'exact', 'unmatched']);
    expect(result.unusedLedgerRows).toBe(0);
  });

  it('copies transfers', () => {
    const result = matchLedger(
      [tx('2026/11/12', '-20.00')],
      [entry('2026/11/12', -2000, '', 'ANZ go')],
    );
    expect(result.matches).toEqual([
      { kind: 'exact', label: { category: '', transfers: 'ANZ go' } },
    ]);
  });

  it('matches within ±3 days in the second pass and takes the closest', () => {
    const result = matchLedger(
      [tx('2026/11/10', '-7.00')],
      [entry('2026/11/13', -700, 'Shopping'), entry('2026/11/09', -700, 'Shopping')],
    );
    expect(result.matches).toEqual([
      { kind: 'near', label: { category: 'Shopping', transfers: '' } },
    ]);
    expect(result.unusedLedgerRows).toBe(1);
  });

  it('does not match beyond 3 days', () => {
    const result = matchLedger([tx('2026/11/10', '-7.00')], [entry('2026/11/14', -700)]);
    expect(result.matches).toEqual([{ kind: 'unmatched' }]);
  });

  it('leaves the row ambiguous when candidates have different labels', () => {
    const result = matchLedger(
      [tx('2026/11/10', '-7.00')],
      [entry('2026/11/09', -700, 'Shopping'), entry('2026/11/12', -700, 'Groceries')],
    );
    expect(result).toEqual({ matches: [{ kind: 'ambiguous' }], unusedLedgerRows: 2 });
  });

  it('runs exact matches before near matches', () => {
    // The first row would take the 11/10 entry as a near match if passes were interleaved.
    const result = matchLedger(
      [tx('2026/11/09', '-7.00'), tx('2026/11/10', '-7.00')],
      [entry('2026/11/10', -700, 'Shopping'), entry('2026/11/08', -700, 'Shopping')],
    );
    expect(result.matches.map((m) => m.kind)).toEqual(['near', 'exact']);
    expect(result.unusedLedgerRows).toBe(0);
  });

  it('does not match amounts with a different sign', () => {
    const result = matchLedger([tx('2026/11/10', '7.00')], [entry('2026/11/10', -700)]);
    expect(result.matches).toEqual([{ kind: 'unmatched' }]);
  });

  it('assigns near matches by distance across rows, so both rows match', () => {
    // Row by row, 11/10 would take 11/11 and leave 11/12 with only 11/08, 4 days away.
    const result = matchLedger(
      [tx('2026/11/10', '-7.00'), tx('2026/11/12', '-7.00')],
      [entry('2026/11/11', -700, 'Shopping'), entry('2026/11/08', -700, 'Shopping')],
    );
    expect(result.matches.map((m) => m.kind)).toEqual(['near', 'near']);
    expect(result.unusedLedgerRows).toBe(0);
  });
});
