export type Thresholds = {
  history: number; // share a label needs among a merchant's history rows
  onnx: number; // probability below which an ONNX prediction goes to review
};

// Chosen with eval-all on 2026-11-22 (see PLAN.md, stage 2a): history on the time split (lowest
// threshold with history accuracy >= 90%), ONNX on the merchant split.
// A history transfer needs at least this many rows for its account: a wrong transfer books money
// in another account, which costs more than a wrong category.
export const MIN_HISTORY_TRANSFER_ROWS = 2;

export const THRESHOLDS: Thresholds = { history: 0.6, onnx: 0.5 };
