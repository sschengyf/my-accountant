import { amountToCents, daysBetween, Transaction } from 'js-bank-statement-core';
import type { Classification } from '../pipeline';

// Same-batch pairing: an outgoing and an incoming transfer at most this many days apart.
export const MAX_PAIR_DAYS = 3;

export type ClassifiedStatement = {
  account: string;
  transactions: Pick<Transaction, 'Date' | 'Amount'>[];
  classifications: Classification[];
};

// What becomes of one transaction. An incoming transfer from uploaded accounts is not output:
// MoneyWiz creates it from the outgoing side. `from` lists the accounts it may have come from.
export type TransferDecision =
  | { output: true; classification: Classification; paired?: true }
  | { output: false; from: string[]; paired?: true };

type Row = {
  account: string;
  date: string;
  cents: number;
  classification: Classification;
};

// The accounts a result points to as the other side of a transfer, even when it is in review.
const transferAccounts = (classification: Classification): string[] => {
  if (classification.kind === 'transfer') return [classification.account];
  if (classification.kind === 'review' && classification.suggestion?.kind === 'transfer') {
    return classification.suggestion.accounts;
  }
  return [];
};

// A decided transfer only pairs with the account it names; a review or a category may pair.
const allowsPair = (classification: Classification, account: string) =>
  classification.kind !== 'transfer' || classification.account === account;

// Whether two rows of different accounts can be the two sides of one transfer.
const canPair = (out: Row, incoming: Row) =>
  incoming.account !== out.account &&
  incoming.cents === -out.cents &&
  allowsPair(out.classification, incoming.account) &&
  allowsPair(incoming.classification, out.account) &&
  (transferAccounts(out.classification).includes(incoming.account) ||
    transferAccounts(incoming.classification).includes(out.account));

// Pairs outgoing with incoming rows of two accounts in the batch: opposite amounts, at most
// MAX_PAIR_DAYS apart, and at least one side already points to the other's account. Each row
// pairs once. Pairs 0 days apart are made first, then 1, 2 and 3, so an earlier row never takes
// the only partner of a later one; within a gap, outgoing rows go by date. Candidates in one
// account give the same result, so the earliest is taken; candidates in different accounts
// leave the outgoing row unpaired.
function pairTransfers(rows: Row[]): Map<Row, Row> {
  const ins = rows.filter((row) => row.cents > 0);
  const outs = rows
    .map((row, order) => ({ row, order }))
    .filter(({ row }) => row.cents < 0)
    .sort((a, b) => a.row.date.localeCompare(b.row.date) || a.order - b.order)
    .map(({ row }) => row);
  const pairs = new Map<Row, Row>();
  const used = new Set<Row>();
  const tied = new Set<Row>();
  for (let gap = 0; gap <= MAX_PAIR_DAYS; gap++) {
    for (const out of outs.filter((row) => !pairs.has(row) && !tied.has(row))) {
      const candidates = ins.filter(
        (row) =>
          !used.has(row) && Math.abs(daysBetween(out.date, row.date)) === gap && canPair(out, row),
      );
      if (candidates.length === 0) continue;
      if (new Set(candidates.map((row) => row.account)).size > 1) {
        tied.add(out);
        continue;
      }
      // Stable sort: the earliest date, then input order.
      const [earliest] = [...candidates].sort((a, b) => a.date.localeCompare(b.date));
      pairs.set(out, earliest);
      used.add(earliest);
    }
  }
  return pairs;
}

// An unpaired incoming row is left out only when it surely came from uploaded accounts. When
// the uploaded accounts are unknown (no accounts.json), a transfer cannot be left out safely nor
// output as a transfer, so it goes to review.
function decideIncoming(
  classification: Classification,
  uploaded: ReadonlySet<string> | undefined,
): TransferDecision {
  const from = transferAccounts(classification);
  const sure =
    classification.kind === 'transfer' ||
    (classification.kind === 'review' && classification.reason === 'rule-multiple-accounts');
  if (!sure || from.length === 0) return { output: true, classification };
  if (!uploaded) {
    return {
      output: true,
      classification: {
        kind: 'review',
        source: 'review',
        reason: 'uploaded-accounts-unknown',
        suggestion: { kind: 'transfer', accounts: from },
      },
    };
  }
  if (from.every((account) => uploaded.has(account))) return { output: false, from };
  return { output: true, classification };
}

// Design decision 16: transfers between uploaded accounts are output on the outgoing side only,
// whether or not the other side is in this batch. `uploaded` is every account whose statements
// are uploaded (accounts with a bank), not only those in this batch; undefined when unknown.
export function decideTransfers(
  batch: ClassifiedStatement[],
  uploaded: ReadonlySet<string> | undefined,
): TransferDecision[][] {
  const rows = batch.map((statement) =>
    statement.transactions.map(
      (transaction, i): Row => ({
        account: statement.account,
        date: transaction.Date,
        cents: amountToCents(transaction.Amount) ?? 0,
        classification: statement.classifications[i],
      }),
    ),
  );
  const pairs = pairTransfers(rows.flat());
  const pairedOut = new Map([...pairs].map(([out, incoming]) => [incoming, out]));

  const decide = (row: Row): TransferDecision => {
    const incoming = pairs.get(row);
    if (incoming) {
      const { classification } = row;
      const kept =
        classification.kind === 'transfer' && classification.account === incoming.account;
      return {
        output: true,
        classification: kept
          ? classification
          : { kind: 'transfer', account: incoming.account, source: 'pairing' },
        paired: true,
      };
    }
    const out = pairedOut.get(row);
    if (out) return { output: false, from: [out.account], paired: true };
    if (row.cents > 0) return decideIncoming(row.classification, uploaded);
    return { output: true, classification: row.classification };
  };
  return rows.map((statementRows) => statementRows.map(decide));
}
