import { Bank, Transaction } from 'js-bank-statement-core';
import type { Classifier } from '../classifiers';
import {
  classifyTransactions,
  PipelineResult,
  PipelineSources,
  Thresholds,
  THRESHOLDS,
} from '../pipeline';
import { decideTransfers, TransferDecision } from '../transfers';

export type Statement = { account: string; bank: Bank; transactions: Transaction[] };

export type BatchResult = { decisions: TransferDecision[][]; warnings: string[] };

// The uploaded accounts are those with a bank in accounts.json; undefined without it.
export function uploadedAccounts(
  sources: Pick<PipelineSources, 'accounts'>,
): Set<string> | undefined {
  if (sources.accounts.status !== 'loaded') return undefined;
  return new Set(
    sources.accounts.value.accounts.filter((a) => a.bank !== undefined).map((a) => a.moneyWizName),
  );
}

// Classifies each statement with its bank's classifier, then decides the transfers across the
// whole batch (design decision 16). Decisions come back per statement, in row order.
export async function classifyBatch(
  batch: Statement[],
  sources: PipelineSources,
  classifierFor: (bank: Bank) => Classifier,
  thresholds: Thresholds = THRESHOLDS,
): Promise<BatchResult> {
  const results: PipelineResult[] = [];
  for (const statement of batch) {
    const { account, bank, transactions } = statement;
    results.push(
      await classifyTransactions(
        transactions,
        { account, bank },
        sources,
        classifierFor(bank),
        thresholds,
      ),
    );
  }
  const decisions = decideTransfers(
    batch.map((statement, i) => ({
      account: statement.account,
      transactions: statement.transactions,
      classifications: results[i].classifications,
    })),
    uploadedAccounts(sources),
  );
  return { decisions, warnings: [...new Set(results.flatMap((r) => r.warnings))] };
}
