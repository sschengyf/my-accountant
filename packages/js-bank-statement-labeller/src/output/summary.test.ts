import { Transaction } from 'js-bank-statement-core';
import { Match } from '../matching';
import { formatSummary, summarize } from './summary';

const tx = (Payee: string, Amount = '-1.00', type = 'EFTPOS'): Transaction => ({
  Date: '2026/11/10',
  'Tran Type': type,
  Payee,
  Memo: 'Ref, 1',
  Amount,
});

const matches: Match[] = [
  { kind: 'exact', label: { category: 'Food & Dining > Groceries', transfers: '' } },
  { kind: 'near', label: { category: '', transfers: 'ANZ go' } },
  { kind: 'ambiguous' },
  { kind: 'unmatched' },
  { kind: 'unmatched' },
];
const transactions = [
  tx('Mock Store'),
  tx('Mock Transfer'),
  tx('Mock Shop'),
  tx('Mock Cafe'),
  tx('', '0.42', 'INTEREST'),
];

describe('summarize', () => {
  it('counts each kind of match, transfers and unmatched interest', () => {
    const summary = summarize(
      transactions,
      { matches, unusedLedgerRows: 4 },
      { statementFiles: 2, ledgerRows: 6, unlabelledLedgerRows: 1 },
    );
    expect(summary).toEqual({
      statementFiles: 2,
      ledgerRows: 6,
      statementRows: 5,
      exact: 1,
      near: 1,
      ambiguous: 1,
      unmatched: 2,
      unmatchedInterest: 1,
      transfers: 1,
      unusedLedgerRows: 4,
      unlabelledLedgerRows: 1,
    });
    const text = formatSummary('mock-account', summary);
    expect(text).toContain('exact 1, near 1, ambiguous 1, unmatched 2 (interest 1)');
    expect(text).toContain('skipped without category 1');
    expect(text).not.toContain('Mock Store');
  });
});
