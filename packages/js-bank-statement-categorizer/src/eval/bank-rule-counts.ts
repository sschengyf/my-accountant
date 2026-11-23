import { labelledTransaction, LabelledRow } from 'js-bank-statement-core';
import { matchBankRule } from '../bank-rules';

// Interest and withholding tax hits over every labelled-file row, including rows the ledger never
// recorded (they are not in any test set). `byLabel` counts the hits by their ledger label.
export type BankRuleCounts = { hits: number; byLabel: Record<string, number> };

const labelOf = (row: LabelledRow) =>
  row.Category || (row.Transfers ? 'transfer' : '(not in the ledger)');

export function bankRuleCounts(rows: LabelledRow[]): BankRuleCounts {
  const labels = rows
    .filter((row) => matchBankRule(labelledTransaction(row)) !== undefined)
    .map(labelOf);
  const byLabel = Object.fromEntries(
    [...new Set(labels)].map((label) => [label, labels.filter((l) => l === label).length]),
  );
  return { hits: labels.length, byLabel };
}
