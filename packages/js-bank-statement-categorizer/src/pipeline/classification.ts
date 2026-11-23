// Where a result came from. `pairing` is a transfer found by same-batch pairing. Stage 4 adds llm.
export type Source = 'bank-rule' | 'account-rule' | 'history' | 'pairing' | 'onnx' | 'review';

// Sources whose answer is a category.
export type CategorySource = 'bank-rule' | 'history' | 'onnx';

export type ReviewReason =
  | 'rule-multiple-accounts' // identifiers of more than one account matched
  | 'history-mixed' // seen before, but no category reaches the threshold
  | 'history-transfer-mixed' // seen before as transfers to different accounts
  | 'history-single-transfer' // a transfer to this account was seen only once
  | 'history-unknown-account' // the transfer account is not in accounts.json
  | 'possible-transfer' // a Tran Type only transfers use, but no rule or history transfer
  | 'uploaded-accounts-unknown' // an incoming transfer, but without accounts.json it is unclear whether the other side is uploaded
  | 'low-confidence' // the classifier's probability is below the threshold
  | 'invalid-category' // the category is not in categories.json after normalisation
  | 'no-categories' // categories.json is missing or invalid, so nothing can be checked
  | 'classifier-failed';

export type Suggestion =
  | { kind: 'category'; category: string; share: number; from: CategorySource }
  | { kind: 'transfer'; accounts: string[] };

// The result for one transaction. `historyRows` is how many history rows the answer rests on.
export type Classification =
  | { kind: 'category'; category: string; source: CategorySource; historyRows?: number }
  | {
      kind: 'transfer';
      account: string;
      source: 'account-rule' | 'history' | 'pairing';
      historyRows?: number;
    }
  | { kind: 'review'; source: 'review'; reason: ReviewReason; suggestion?: Suggestion };

export const review = (reason: ReviewReason, suggestion?: Suggestion): Classification => ({
  kind: 'review',
  source: 'review',
  reason,
  ...(suggestion && { suggestion }),
});
