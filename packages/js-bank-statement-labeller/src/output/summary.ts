import { Transaction } from 'js-bank-statement-core';
import { MatchResult } from '../matching';

export type Summary = {
  statementFiles: number;
  statementRows: number;
  exact: number;
  near: number;
  ambiguous: number;
  unmatched: number;
  unmatchedInterest: number; // part of `unmatched`
  transfers: number; // matched rows labelled as a transfer
  ledgerRows: number; // ledger rows used for matching
  unusedLedgerRows: number;
  unlabelledLedgerRows: number; // balance adjustments, not matched
};

// Interest was never recorded in MoneyWiz (balances were adjusted by hand), so interest rows
// are expected to stay unmatched and are counted apart.
const looksLikeInterest = (tx: Transaction) =>
  /interest/i.test(`${tx['Tran Type']} ${tx.Payee} ${tx.Memo}`);

export function summarize(
  transactions: Transaction[],
  { matches, unusedLedgerRows }: MatchResult,
  counts: Pick<Summary, 'statementFiles' | 'ledgerRows' | 'unlabelledLedgerRows'>,
): Summary {
  const count = (kind: string) => matches.filter((match) => match.kind === kind).length;
  return {
    ...counts,
    statementRows: transactions.length,
    exact: count('exact'),
    near: count('near'),
    ambiguous: count('ambiguous'),
    unmatched: count('unmatched'),
    unmatchedInterest: transactions.filter(
      (tx, i) => matches[i].kind === 'unmatched' && looksLikeInterest(tx),
    ).length,
    transfers: matches.filter((match) => 'label' in match && match.label.transfers !== '').length,
    unusedLedgerRows,
  };
}

// Counts only: summaries are printed and must not contain payees or amounts.
export function formatSummary(accountDir: string, s: Summary): string {
  return [
    `${accountDir}: ${s.statementRows} statement rows from ${s.statementFiles} file(s)`,
    `  exact ${s.exact}, near ${s.near}, ambiguous ${s.ambiguous}, unmatched ${s.unmatched} (interest ${s.unmatchedInterest})`,
    `  transfers ${s.transfers}; ledger rows ${s.ledgerRows}, unused ${s.unusedLedgerRows}; skipped without category ${s.unlabelledLedgerRows}`,
  ].join('\n');
}
