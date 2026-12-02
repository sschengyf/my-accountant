import { Transaction } from 'js-bank-statement-core';

// What a classifier may use besides the transactions: the account they belong to, its notes,
// the valid categories with their descriptions and, per category, merchants this account booked
// to it. ONNX ignores it.
export type ClassifyContext = {
  account: string;
  notes?: string;
  categories: { name: string; description?: string }[];
  examples: Record<string, string[]>;
};

// A third-layer classifier's answer for one transaction. ONNX gives a probability, held to a
// threshold; the LLM says whether it is confident. Either output is untrusted; the pipeline
// normalises and validates it.
export type ClassifierPrediction =
  | { source: 'onnx'; category: string; probability: number }
  | { source: 'llm'; category: string; confident: boolean };

// One entry per transaction, in order; undefined where this classifier gave no answer (a timeout,
// a deadline, an unreadable reply), so a fallback can try. Warnings hold counts only.
export type ClassifierResult =
  | { ok: true; predictions: (ClassifierPrediction | undefined)[]; warnings?: string[] }
  | { ok: false; error: string };

export interface Classifier {
  readonly name: string; // for warnings
  // Picks a category for transactions that rules and history did not decide.
  classify(transactions: Transaction[], context: ClassifyContext): Promise<ClassifierResult>;
}
