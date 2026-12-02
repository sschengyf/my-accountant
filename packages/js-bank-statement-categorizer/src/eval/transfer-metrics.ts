import { amountToCents } from 'js-bank-statement-core';
import { Sample } from '../samples';
import { TransferDecision } from '../transfers';

// Transfers between uploaded accounts, judged against the ledger (design decision 16).
export type TransferMetrics = {
  outgoing: number; // ledger transfers out to another uploaded account
  outgoingRight: number; // output as a transfer to that account
  paired: number; // outgoing rows paired within the batch
  incoming: number; // ledger transfers in from another uploaded account
  incomingReview: number; // output as review, for you to delete
  incomingOutput: number; // output as a category or transfer: MoneyWiz would book them twice
  leftOut: number; // incoming rows not output
  leftOutTransfers: number; // of those, ledger transfers from an uploaded account (the rest is lost income)
};

export type TransferStatement = {
  samples: Pick<Sample, 'Amount' | 'Transfers'>[];
  decisions: TransferDecision[];
};

type Row = { sample: TransferStatement['samples'][number]; decision: TransferDecision };

export function transferMetrics(
  statements: TransferStatement[],
  uploaded: ReadonlySet<string>,
): TransferMetrics {
  const rows: Row[] = statements.flatMap((s) =>
    s.samples.map((sample, i) => ({ sample, decision: s.decisions[i] })),
  );
  const cents = (row: Row) => amountToCents(row.sample.Amount) ?? 0;
  const internal = (row: Row) => uploaded.has(row.sample.Transfers);
  const outgoing = rows.filter((row) => internal(row) && cents(row) < 0);
  const incoming = rows.filter((row) => internal(row) && cents(row) > 0);
  const output = (row: Row) => (row.decision.output ? row.decision.classification : undefined);
  const leftOut = rows.filter((row) => !row.decision.output);
  return {
    outgoing: outgoing.length,
    outgoingRight: outgoing.filter((row) => {
      const result = output(row);
      return result?.kind === 'transfer' && result.account === row.sample.Transfers;
    }).length,
    paired: rows.filter((row) => row.decision.paired && cents(row) < 0).length,
    incoming: incoming.length,
    incomingReview: incoming.filter((row) => output(row)?.kind === 'review').length,
    incomingOutput: incoming.filter((row) => {
      const kind = output(row)?.kind;
      return kind === 'category' || kind === 'transfer';
    }).length,
    leftOut: leftOut.length,
    leftOutTransfers: leftOut.filter(internal).length,
  };
}
