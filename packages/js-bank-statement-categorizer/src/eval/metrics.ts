import { isTransfer, Sample } from './sample';

// Where a prediction came from. Later stages add account-rule, history and llm.
export type Source = 'onnx' | 'review';

export type Prediction =
  | { kind: 'category'; category: string; source: Source }
  | { kind: 'transfer'; account: string; source: Source }
  | { kind: 'review'; source: Source };

export type TimeMetrics = {
  rows: number;
  correct: number;
  spendingRows: number;
  spendingCorrect: number;
  transferRows: number;
  transfersRecognised: number; // transfers predicted with the right account
  transfersAsSpending: number; // transfers given a spending category
  spendingAsTransfer: number; // spending predicted as a transfer
  review: number;
  sources: Partial<Record<Source, number>>;
};

export type MerchantMetrics = {
  rows: number;
  answered: number; // not sent to review
  correct: number; // among answered
  review: number;
};

const isCorrect = (sample: Sample, prediction: Prediction) =>
  isTransfer(sample)
    ? prediction.kind === 'transfer' && prediction.account === sample.Transfers
    : prediction.kind === 'category' && prediction.category === sample.Category;

const countWhere = <T>(items: T[], test: (item: T, i: number) => boolean) =>
  items.filter(test).length;

export function timeMetrics(samples: Sample[], predictions: Prediction[]): TimeMetrics {
  const at = (i: number) => predictions[i];
  const spending = (s: Sample) => !isTransfer(s);
  return {
    rows: samples.length,
    correct: countWhere(samples, (s, i) => isCorrect(s, at(i))),
    spendingRows: countWhere(samples, spending),
    spendingCorrect: countWhere(samples, (s, i) => spending(s) && isCorrect(s, at(i))),
    transferRows: countWhere(samples, isTransfer),
    transfersRecognised: countWhere(samples, (s, i) => isTransfer(s) && isCorrect(s, at(i))),
    transfersAsSpending: countWhere(samples, (s, i) => isTransfer(s) && at(i).kind === 'category'),
    spendingAsTransfer: countWhere(samples, (s, i) => spending(s) && at(i).kind === 'transfer'),
    review: countWhere(predictions, (p) => p.kind === 'review'),
    sources: predictions.reduce<Partial<Record<Source, number>>>(
      (counts, p) => ({ ...counts, [p.source]: (counts[p.source] ?? 0) + 1 }),
      {},
    ),
  };
}

export function merchantMetrics(samples: Sample[], predictions: Prediction[]): MerchantMetrics {
  return {
    rows: samples.length,
    answered: countWhere(predictions, (p) => p.kind !== 'review'),
    correct: countWhere(
      samples,
      (s, i) => predictions[i].kind !== 'review' && isCorrect(s, predictions[i]),
    ),
    review: countWhere(predictions, (p) => p.kind === 'review'),
  };
}

// Applies `metric` to each account's rows, keyed by account name in code-unit order.
export function byAccount<M>(
  samples: Sample[],
  predictions: Prediction[],
  metric: (samples: Sample[], predictions: Prediction[]) => M,
): Record<string, M> {
  const accounts = [...new Set(samples.map((sample) => sample.Account))].sort();
  return Object.fromEntries(
    accounts.map((account) => {
      const indexes = samples.flatMap((s, i) => (s.Account === account ? [i] : []));
      return [
        account,
        metric(
          indexes.map((i) => samples[i]),
          indexes.map((i) => predictions[i]),
        ),
      ];
    }),
  );
}
