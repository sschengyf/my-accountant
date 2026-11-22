import { Transaction } from 'js-bank-statement-core';

// A third-layer classifier: picks a category for transactions that rules and history did not
// decide. Its output is untrusted; the pipeline normalises and validates it.
export type ClassifierPrediction = { category: string; probability: number };

export type ClassifierResult =
  | { ok: true; predictions: ClassifierPrediction[] }
  | { ok: false; error: string };

export interface Classifier {
  readonly source: 'onnx';
  // One prediction per transaction, in order.
  classify(transactions: Transaction[]): Promise<ClassifierResult>;
}
