import { Classification, ReviewReason, Source } from '../pipeline';
import { isTransfer, Sample } from '../samples';

export type Prediction = Classification;

export type Tally = { rows: number; correct: number };

export type TimeMetrics = {
  rows: number;
  correct: number; // review counts as wrong
  spendingRows: number;
  spendingCorrect: number;
  transferRows: number;
  transfersRecognised: number; // transfers predicted with the right account
  transfersWrongAccount: number; // transfers predicted to another account
  transfersAsSpending: number; // transfers given a spending category
  transfersAsSpendingTransferOnly: number; // of those, with a transfer-only Tran Type
  spendingAsTransfer: number; // spending predicted as a transfer
  review: number;
  reviewReasons: Partial<Record<ReviewReason, number>>;
  sources: Partial<Record<Source, Tally>>; // rows each source answered, and how many were right
  historySingleRow: Tally; // history answers resting on one row
};

export type MerchantMetrics = {
  rows: number;
  answered: number; // not sent to review
  correct: number; // among answered
  review: number;
  suggestionCorrect: number; // review rows with the right category among their suggestions
};

export const isCorrect = (sample: Sample, prediction: Prediction) =>
  isTransfer(sample)
    ? prediction.kind === 'transfer' && prediction.account === sample.Transfers
    : prediction.kind === 'category' && prediction.category === sample.Category;

// The categories a review row suggests: its suggestion and the alternative.
const suggestedCategories = (prediction: Prediction): string[] =>
  prediction.kind === 'review'
    ? [prediction.suggestion, prediction.alternative].flatMap((s) =>
        s?.kind === 'category' ? [s.category] : [],
      )
    : [];

const countWhere = <T>(items: T[], test: (item: T, i: number) => boolean) =>
  items.filter(test).length;

const tally = (
  samples: Sample[],
  predictions: Prediction[],
  where: (p: Prediction) => boolean,
) => ({
  rows: countWhere(predictions, where),
  correct: countWhere(samples, (s, i) => where(predictions[i]) && isCorrect(s, predictions[i])),
});

const countBy = <K extends string>(keys: K[]) =>
  keys.reduce<Partial<Record<K, number>>>(
    (counts, key) => ({ ...counts, [key]: (counts[key] ?? 0) + 1 }),
    {},
  );

// `transferOnly` tells whether a row's Tran Type is one only transfers use.
export const timeMetrics =
  (transferOnly: (sample: Sample) => boolean) =>
  (samples: Sample[], predictions: Prediction[]): TimeMetrics => {
    const at = (i: number) => predictions[i];
    const spending = (s: Sample) => !isTransfer(s);
    const asSpending = (s: Sample, i: number) => isTransfer(s) && at(i).kind === 'category';
    const usedSources = [...new Set(predictions.map((p) => p.source))].sort();
    return {
      rows: samples.length,
      correct: countWhere(samples, (s, i) => isCorrect(s, at(i))),
      spendingRows: countWhere(samples, spending),
      spendingCorrect: countWhere(samples, (s, i) => spending(s) && isCorrect(s, at(i))),
      transferRows: countWhere(samples, isTransfer),
      transfersRecognised: countWhere(samples, (s, i) => isTransfer(s) && isCorrect(s, at(i))),
      transfersWrongAccount: countWhere(
        samples,
        (s, i) => isTransfer(s) && at(i).kind === 'transfer' && !isCorrect(s, at(i)),
      ),
      transfersAsSpending: countWhere(samples, asSpending),
      transfersAsSpendingTransferOnly: countWhere(
        samples,
        (s, i) => asSpending(s, i) && transferOnly(s),
      ),
      spendingAsTransfer: countWhere(samples, (s, i) => spending(s) && at(i).kind === 'transfer'),
      review: countWhere(predictions, (p) => p.kind === 'review'),
      reviewReasons: countBy(predictions.flatMap((p) => (p.kind === 'review' ? [p.reason] : []))),
      sources: Object.fromEntries(
        usedSources.map((source) => [
          source,
          tally(samples, predictions, (p) => p.source === source),
        ]),
      ),
      historySingleRow: tally(
        samples,
        predictions,
        (p) => p.kind !== 'review' && p.source === 'history' && p.historyRows === 1,
      ),
    };
  };

export function merchantMetrics(samples: Sample[], predictions: Prediction[]): MerchantMetrics {
  return {
    rows: samples.length,
    answered: countWhere(predictions, (p) => p.kind !== 'review'),
    correct: countWhere(
      samples,
      (s, i) => predictions[i].kind !== 'review' && isCorrect(s, predictions[i]),
    ),
    review: countWhere(predictions, (p) => p.kind === 'review'),
    suggestionCorrect: countWhere(
      samples,
      (s, i) => !isTransfer(s) && suggestedCategories(predictions[i]).includes(s.Category),
    ),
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
