import { Bank, CategoriesConfig, Transaction } from 'js-bank-statement-core';
import { matchAccounts } from '../account-rules';
import { matchBankRule } from '../bank-rules';
import type { ClassifierPrediction } from '../classifiers';
import { Account } from '../config';
import { History, lookupHistory } from '../history';
import { checkCategory, normalizeWith } from './check-category';
import { CategorySuggestion, Classification, review } from './classification';
import { MIN_HISTORY_TRANSFER_ROWS } from './thresholds';
import { TRANSFER_ONLY_TRAN_TYPES } from './transfer-tran-types';

export type LayerContext = {
  account: string;
  bank: Bank;
  accounts?: Pick<Account, 'moneyWizName' | 'identifiers'>[]; // undefined: rules skipped, history transfer accounts not checked
  history?: Pick<History, 'accounts'>; // undefined: history skipped
  categories?: Pick<CategoriesConfig, 'categories' | 'aliases'>; // undefined: nothing can be checked
  historyThreshold: number;
};

// Layers 0 to 2 (interest and tax, account rules, history) and the transfer-only Tran Type check.
// Returns undefined when the transaction should go to the classifier.
export function decideBeforeClassifier(
  transaction: Transaction,
  context: LayerContext,
): Classification | undefined {
  const bankCategory = matchBankRule(transaction);
  if (bankCategory) {
    const checked = checkCategory(bankCategory, context.categories, 'bank-rule', 1);
    return checked.ok
      ? { kind: 'category', category: checked.category, source: 'bank-rule' }
      : checked.review;
  }
  if (context.accounts) {
    const hits = matchAccounts(transaction, context.account, context.accounts);
    if (hits.length === 1) return { kind: 'transfer', account: hits[0], source: 'account-rule' };
    if (hits.length > 1)
      return review('rule-multiple-accounts', { kind: 'transfer', accounts: hits });
  }
  const transferOnly = TRANSFER_ONLY_TRAN_TYPES[context.bank].includes(transaction['Tran Type']);
  if (context.history) {
    const match = lookupHistory(
      context.history,
      context.account,
      transaction,
      context.historyThreshold,
    );
    switch (match.kind) {
      case 'transfer': {
        const suggestion = { kind: 'transfer' as const, accounts: [match.account] };
        if (match.rows < MIN_HISTORY_TRANSFER_ROWS) {
          return review('history-single-transfer', suggestion);
        }
        if (context.accounts && !context.accounts.some((a) => a.moneyWizName === match.account)) {
          return review('history-unknown-account', suggestion);
        }
        return {
          kind: 'transfer',
          account: match.account,
          source: 'history',
          historyRows: match.count,
        };
      }
      case 'category': {
        const checked = checkCategory(match.category, context.categories, 'history', match.share);
        if (!checked.ok) return checked.review;
        // These Tran Types were only ever transfers, so a past category for the merchant is suspect.
        if (transferOnly) {
          return review('possible-transfer', {
            kind: 'category',
            category: checked.category,
            share: match.share,
            from: 'history',
          });
        }
        return {
          kind: 'category',
          category: checked.category,
          source: 'history',
          historyRows: match.count,
        };
      }
      case 'transfer-mixed':
        return review('history-transfer-mixed', { kind: 'transfer', accounts: match.accounts });
      case 'mixed': {
        const category = normalizeWith(match.category, context.categories);
        return review('history-mixed', {
          kind: 'category',
          category,
          share: match.share,
          from: 'history',
        });
      }
    }
  }
  if (transferOnly) return review('possible-transfer');
  return undefined;
}

type Opinion =
  | { ok: true; category: string; sure: boolean; suggestion: CategorySuggestion }
  | { ok: false; review: Classification };

// A prediction normalised and checked against categories.json, and whether the classifier is sure
// of it: an ONNX probability at or above the threshold, or an LLM answer it is confident in.
function opinion(
  prediction: ClassifierPrediction,
  categories: LayerContext['categories'],
  onnxThreshold: number,
): Opinion {
  const share = prediction.source === 'onnx' ? prediction.probability : undefined;
  const checked = checkCategory(prediction.category, categories, prediction.source, share);
  if (!checked.ok) return checked;
  const sure =
    prediction.source === 'onnx' ? prediction.probability >= onnxThreshold : prediction.confident;
  return {
    ok: true,
    category: checked.category,
    sure,
    suggestion: {
      kind: 'category',
      category: checked.category,
      from: prediction.source,
      ...(share !== undefined ? { share } : !sure && { unsure: true as const }),
    },
  };
}

// An opinion on its own: its category when the classifier is sure, otherwise review.
const alone = (checked: Opinion): Classification =>
  !checked.ok
    ? checked.review
    : checked.sure
      ? { kind: 'category', category: checked.category, source: checked.suggestion.from }
      : review('low-confidence', checked.suggestion);

// One classifier's prediction: its category when it is sure, otherwise review.
export const fromClassifier = (
  prediction: ClassifierPrediction,
  categories: LayerContext['categories'],
  onnxThreshold: number,
): Classification => alone(opinion(prediction, categories, onnxThreshold));

// Layer 3 (stage 4, plan C): the classifier (ONNX) and the second opinion (the LLM) together.
// A sure classifier stands unless the second opinion confidently names another category; an
// unsure one stands when the second opinion confidently names the same. Anything else goes to
// review with both suggestions, the second opinion's first; when the classifier gave no valid
// answer its reason stays. Without a valid second opinion this is fromClassifier.
export function combineOpinions(
  classifier: ClassifierPrediction | undefined,
  secondOpinion: ClassifierPrediction | undefined,
  categories: LayerContext['categories'],
  onnxThreshold: number,
): Classification {
  const first = classifier
    ? opinion(classifier, categories, onnxThreshold)
    : { ok: false as const, review: review('classifier-failed') };
  const second = secondOpinion && opinion(secondOpinion, categories, onnxThreshold);
  if (!second?.ok) return alone(first);
  if (!first.ok) {
    const reason = first.review.kind === 'review' ? first.review.reason : 'classifier-failed';
    return review(reason, second.suggestion);
  }
  if (first.sure) {
    return second.sure && second.category !== first.category
      ? review('classifiers-disagree', second.suggestion, first.suggestion)
      : alone(first);
  }
  return second.sure && second.category === first.category
    ? { kind: 'category', category: second.category, source: second.suggestion.from }
    : review('low-confidence', second.suggestion, first.suggestion);
}
