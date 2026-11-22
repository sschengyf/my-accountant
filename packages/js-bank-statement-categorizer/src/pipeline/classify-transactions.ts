import { Bank, Transaction } from 'js-bank-statement-core';
import type { Classifier } from '../classifiers';
import { FileState } from '../files';
import { Classification, review } from './classification';
import { decideBeforeClassifier, fromClassifier, LayerContext } from './layers';
import { PipelineSources, sourceWarnings } from './sources';
import { Thresholds, THRESHOLDS } from './thresholds';

export type PipelineResult = { classifications: Classification[]; warnings: string[] };

const loaded = <T>(state: FileState<T>) => (state.status === 'loaded' ? state.value : undefined);

// Classifies one account's transactions: account rules, history, then the classifier for the
// rest in one call. A failing classifier sends its transactions to review; nothing throws.
export async function classifyTransactions(
  transactions: Transaction[],
  statement: { account: string; bank: Bank },
  sources: PipelineSources,
  classifier: Classifier,
  thresholds: Thresholds = THRESHOLDS,
): Promise<PipelineResult> {
  const accounts = loaded(sources.accounts);
  const accountKnown =
    !accounts || accounts.accounts.some((a) => a.moneyWizName === statement.account);
  const categories = loaded(sources.categories);
  const context: LayerContext = {
    ...statement,
    accounts: accounts?.accounts,
    history: accountKnown ? loaded(sources.history) : undefined,
    categories,
    historyThreshold: thresholds.history,
  };
  const warnings = sourceWarnings(sources, statement.account);

  const decided = transactions.map((transaction) => decideBeforeClassifier(transaction, context));
  const pending = decided.flatMap((result, i) => (result ? [] : [i]));
  if (pending.length === 0) return { classifications: decided as Classification[], warnings };

  const result = await classifier.classify(pending.map((i) => transactions[i]));
  const fromLayer3 = new Map<number, Classification>(
    pending.map((index, n) => [
      index,
      result.ok
        ? fromClassifier(result.predictions[n], categories, thresholds.onnx)
        : review('classifier-failed'),
    ]),
  );
  return {
    classifications: decided.map((result, i) => result ?? fromLayer3.get(i)!),
    warnings: result.ok ? warnings : [...warnings, `${classifier.source}: ${result.error}.`],
  };
}
