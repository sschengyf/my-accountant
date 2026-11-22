// Where a result came from. Stage 4 adds llm.
export type Source = 'account-rule' | 'history' | 'onnx' | 'review';

export type ReviewReason =
  | 'rule-multiple-accounts' // identifiers of more than one account matched
  | 'history-mixed' // seen before, but no category reaches the threshold
  | 'history-transfer-mixed' // seen before as transfers to different accounts
  | 'history-single-transfer' // a transfer to this account was seen only once
  | 'history-unknown-account' // the transfer account is not in accounts.json
  | 'possible-transfer' // a Tran Type only transfers use, but no rule or history transfer
  | 'low-confidence' // the classifier's probability is below the threshold
  | 'invalid-category' // the category is not in categories.json after normalisation
  | 'no-categories' // categories.json is missing or invalid, so nothing can be checked
  | 'classifier-failed';

export type Suggestion =
  | { kind: 'category'; category: string; share: number; from: 'history' | 'onnx' }
  | { kind: 'transfer'; accounts: string[] };

// The result for one transaction. `historyRows` is how many history rows the answer rests on.
export type Classification =
  | { kind: 'category'; category: string; source: 'history' | 'onnx'; historyRows?: number }
  | { kind: 'transfer'; account: string; source: 'account-rule' | 'history'; historyRows?: number }
  | { kind: 'review'; source: 'review'; reason: ReviewReason; suggestion?: Suggestion };

export const review = (reason: ReviewReason, suggestion?: Suggestion): Classification => ({
  kind: 'review',
  source: 'review',
  reason,
  ...(suggestion && { suggestion }),
});
