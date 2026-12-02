import { amountToCents, daysBetween, Transaction } from 'js-bank-statement-core';

// The ledger fields that matching compares and copies.
export type LedgerEntry = { date: string; cents: number; category: string; transfers: string };

export type Label = { category: string; transfers: string };

export type Match = { kind: 'exact' | 'near'; label: Label } | { kind: 'ambiguous' | 'unmatched' };

export type MatchResult = { matches: Match[]; unusedLedgerRows: number };

export const NEAR_MATCH_DAYS = 3;

const labelOf = (entry: LedgerEntry): Label => ({
  category: entry.category,
  transfers: entry.transfers,
});

const sameLabel = (a: Label, b: Label) => a.category === b.category && a.transfers === b.transfers;

// Matches statement rows to ledger rows of the same account, each ledger row at most once.
// Pass 1: same date and amount, in statement order.
// Pass 2: rows still unmatched look for the same amount within ±3 days. A row whose candidates
// disagree on the label is ambiguous and takes nothing. The rest get as many matches as possible,
// preferring closer dates, so one row taking its closest candidate never leaves another row
// without one when both could match.
export function matchLedger(transactions: Transaction[], ledger: LedgerEntry[]): MatchResult {
  const used = new Set<number>();
  const cents = transactions.map((tx) => amountToCents(tx.Amount));

  const exact = transactions.map((tx, i): Match | undefined => {
    const j = ledger.findIndex(
      (entry, k) => !used.has(k) && entry.date === tx.Date && entry.cents === cents[i],
    );
    if (j < 0) return undefined;
    used.add(j);
    return { kind: 'exact', label: labelOf(ledger[j]) };
  });

  const candidatesOf = (i: number) =>
    ledger
      .map((entry, j) => ({ j, distance: Math.abs(daysBetween(transactions[i].Date, entry.date)) }))
      .filter(({ j, distance }) => {
        return !used.has(j) && ledger[j].cents === cents[i] && distance <= NEAR_MATCH_DAYS;
      });

  const pending = transactions.map((_, i) => i).filter((i) => !exact[i]);
  const candidates = new Map(pending.map((i) => [i, candidatesOf(i)]));
  const ambiguous = new Set(
    pending.filter((i) => {
      const labels = candidates.get(i)!.map(({ j }) => labelOf(ledger[j]));
      return labels.some((label) => !sameLabel(label, labels[0]));
    }),
  );

  // Maximum one-to-one assignment (augmenting paths), trying the closest candidates first:
  // a row may move to its next candidate so that another row can match too.
  const rowOfEntry = new Map<number, number>();
  const assign = (i: number, seen: Set<number>): boolean =>
    candidates
      .get(i)!
      .slice()
      .sort((a, b) => a.distance - b.distance || a.j - b.j)
      .some(({ j }) => {
        if (seen.has(j)) return false;
        seen.add(j);
        const holder = rowOfEntry.get(j);
        if (holder !== undefined && !assign(holder, seen)) return false;
        rowOfEntry.set(j, i);
        return true;
      });
  pending.filter((i) => !ambiguous.has(i)).forEach((i) => assign(i, new Set()));
  const near = new Map([...rowOfEntry].map(([j, i]) => [i, j]));
  near.forEach((j) => used.add(j));

  const matches = transactions.map((_, i): Match => {
    if (exact[i]) return exact[i]!;
    if (ambiguous.has(i)) return { kind: 'ambiguous' };
    const j = near.get(i);
    return j === undefined ? { kind: 'unmatched' } : { kind: 'near', label: labelOf(ledger[j]) };
  });

  return { matches, unusedLedgerRows: ledger.length - used.size };
}
