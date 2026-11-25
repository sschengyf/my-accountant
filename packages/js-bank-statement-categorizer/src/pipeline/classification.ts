// Where a result came from. `pairing` is a transfer found by same-batch pairing; `llm` is Ollama.
export type Source =
  | 'bank-rule'
  | 'account-rule'
  | 'history'
  | 'pairing'
  | 'llm'
  | 'onnx'
  | 'review';

// Sources whose answer is a category.
export type CategorySource = 'bank-rule' | 'history' | 'llm' | 'onnx';

export type ReviewReason =
  | 'rule-multiple-accounts' // identifiers of more than one account matched
  | 'history-mixed' // seen before, but no category reaches the threshold
  | 'history-transfer-mixed' // seen before as transfers to different accounts
  | 'history-single-transfer' // a transfer to this account was seen only once
  | 'history-unknown-account' // the transfer account is not in accounts.json
  | 'possible-transfer' // a Tran Type only transfers use, but no rule or history transfer
  | 'uploaded-accounts-unknown' // an incoming transfer, but without accounts.json it is unclear whether the other side is uploaded
  | 'low-confidence' // ONNX's probability is below the threshold and the LLM did not confirm it
  | 'classifiers-disagree' // ONNX is sure, but the LLM confidently names another category
  | 'invalid-category' // the category is not in categories.json after normalisation
  | 'no-categories' // categories.json is missing or invalid, so nothing can be checked
  | 'classifier-failed';

// `share`: the history share or classifier probability; the LLM gives none, only whether it is
// unsure.
export type CategorySuggestion = {
  kind: 'category';
  category: string;
  share?: number;
  from: CategorySource;
  unsure?: true;
};

export type Suggestion = CategorySuggestion | { kind: 'transfer'; accounts: string[] };

// The result for one transaction. `historyRows` is how many history rows the answer rests on.
export type Classification =
  | { kind: 'category'; category: string; source: CategorySource; historyRows?: number }
  | {
      kind: 'transfer';
      account: string;
      source: 'account-rule' | 'history' | 'pairing';
      historyRows?: number;
    }
  | {
      kind: 'review';
      source: 'review';
      reason: ReviewReason;
      suggestion?: Suggestion;
      alternative?: CategorySuggestion; // a second suggestion: ONNX's when the LLM's comes first
    };

export const review = (
  reason: ReviewReason,
  suggestion?: Suggestion,
  alternative?: CategorySuggestion,
): Classification => ({
  kind: 'review',
  source: 'review',
  reason,
  ...(suggestion && { suggestion }),
  ...(alternative && { alternative }),
});
