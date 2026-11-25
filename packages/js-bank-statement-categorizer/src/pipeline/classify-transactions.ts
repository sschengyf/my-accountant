import { Bank, Transaction } from 'js-bank-statement-core';
import type { Classifier, ClassifierPrediction, ClassifyContext } from '../classifiers';
import { FileState } from '../files';
import { Classification } from './classification';
import { classifyContext } from './classify-context';
import { combineOpinions, decideBeforeClassifier, LayerContext } from './layers';
import { PipelineSources, sourceWarnings } from './sources';
import { Thresholds, THRESHOLDS } from './thresholds';

export type PipelineResult = { classifications: Classification[]; warnings: string[] };

// Layer 3: the classifier (ONNX), and an optional second opinion (Ollama).
export type Layer3 = { classifier: Classifier; secondOpinion?: Classifier };

const loaded = <T>(state: FileState<T>) => (state.status === 'loaded' ? state.value : undefined);

export type Answers = { predictions: (ClassifierPrediction | undefined)[]; warnings: string[] };

const NO_ANSWERS: Answers = { predictions: [], warnings: [] };

// Classifier output is untrusted: one prediction per transaction or none are used. A failure or
// a wrong count answers nothing and becomes a warning.
export async function askClassifier(
  classifier: Classifier,
  transactions: Transaction[],
  context: ClassifyContext,
): Promise<Answers> {
  const result = await classifier.classify(transactions, context);
  const none = Array<undefined>(transactions.length).fill(undefined);
  if (!result.ok) return { predictions: none, warnings: [`${classifier.name}: ${result.error}.`] };
  if (result.predictions.length !== transactions.length) {
    return { predictions: none, warnings: [`${classifier.name}: wrong number of predictions.`] };
  }
  return { predictions: result.predictions, warnings: result.warnings ?? [] };
}

// Classifies one account's transactions: account rules, history, then the classifier and the
// second opinion for the rest, one call each, combined row by row. Transactions without a
// usable answer go to review; nothing throws.
export async function classifyTransactions(
  transactions: Transaction[],
  statement: { account: string; bank: Bank },
  sources: PipelineSources,
  layer3: Layer3,
  thresholds: Thresholds = THRESHOLDS,
): Promise<PipelineResult> {
  const accounts = loaded(sources.accounts);
  const account = accounts?.accounts.find((a) => a.moneyWizName === statement.account);
  const accountKnown = !accounts || account !== undefined;
  const categories = loaded(sources.categories);
  const context: LayerContext = {
    ...statement,
    // An unlisted account skips rules too: its own identifiers could not be skipped.
    accounts: accountKnown ? accounts?.accounts : undefined,
    history: accountKnown ? loaded(sources.history) : undefined,
    categories,
    historyThreshold: thresholds.history,
  };
  const warnings = sourceWarnings(sources, statement.account);

  const decided = transactions.map((transaction) => decideBeforeClassifier(transaction, context));
  const pending = decided.flatMap((result, i) => (result ? [] : [i]));
  if (pending.length === 0) return { classifications: decided as Classification[], warnings };

  const classifyWith = classifyContext(context, account?.notes);
  const toClassify = pending.map((i) => transactions[i]);
  // Independent, so asked at once. Without categories.json no answer could be checked, so the
  // second opinion is not asked.
  const [first, second] = await Promise.all([
    askClassifier(layer3.classifier, toClassify, classifyWith),
    layer3.secondOpinion && categories
      ? askClassifier(layer3.secondOpinion, toClassify, classifyWith)
      : NO_ANSWERS,
  ]);
  const fromLayer3 = new Map(
    pending.map((index, n) => [
      index,
      combineOpinions(first.predictions[n], second.predictions[n], categories, thresholds.onnx),
    ]),
  );
  return {
    classifications: decided.map((result, i) => result ?? fromLayer3.get(i)!),
    warnings: [...warnings, ...first.warnings, ...second.warnings],
  };
}
