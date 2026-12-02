import { Prediction, isCorrect } from './metrics';
import { isTransfer, Sample } from '../samples';

export const HISTORY_SWEEP = [0.6, 0.7, 0.8, 0.9, 1.0];
export const ONNX_SWEEP = [0, 0.3, 0.5, 0.7, 0.9];

// One threshold's outcome for one layer. `transferErrors` counts the layer's spending answers
// that were transfers and transfer answers that were spending.
export type SweepRow = {
  threshold: number;
  rows: number;
  answered: number;
  correct: number;
  review: number;
  transferErrors: number;
};

export function sweepRow(
  threshold: number,
  samples: Sample[],
  predictions: Prediction[],
  layer: 'history' | 'onnx',
): SweepRow {
  const answered = samples.flatMap((s, i) => (predictions[i].source === layer ? [i] : []));
  return {
    threshold,
    rows: samples.length,
    answered: answered.length,
    correct: answered.filter((i) => isCorrect(samples[i], predictions[i])).length,
    review: predictions.filter((p) => p.kind === 'review').length,
    transferErrors: answered.filter((i) =>
      isTransfer(samples[i])
        ? predictions[i].kind === 'category'
        : predictions[i].kind === 'transfer',
    ).length,
  };
}
