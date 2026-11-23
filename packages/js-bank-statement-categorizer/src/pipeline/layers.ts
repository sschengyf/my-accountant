import { Bank, CategoriesConfig, Transaction } from 'js-bank-statement-core';
import { matchAccounts } from '../account-rules';
import { matchBankRule } from '../bank-rules';
import type { ClassifierPrediction } from '../classifiers';
import { Account } from '../config';
import { History, lookupHistory } from '../history';
import { checkCategory, normalizeWith } from './check-category';
import { Classification, review } from './classification';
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

// Layer 3: a classifier's prediction, normalised, checked and held to the threshold.
export function fromClassifier(
  prediction: ClassifierPrediction,
  categories: LayerContext['categories'],
  threshold: number,
): Classification {
  const checked = checkCategory(prediction.category, categories, 'onnx', prediction.probability);
  if (!checked.ok) return checked.review;
  if (prediction.probability < threshold) {
    return review('low-confidence', {
      kind: 'category',
      category: checked.category,
      share: prediction.probability,
      from: 'onnx',
    });
  }
  return { kind: 'category', category: checked.category, source: 'onnx' };
}
