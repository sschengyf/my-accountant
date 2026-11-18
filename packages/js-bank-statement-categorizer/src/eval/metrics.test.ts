import { labelledRow } from '../../test/fixtures/labelled-row';
import { byAccount, merchantMetrics, Prediction, timeMetrics } from './metrics';

const groceries = labelledRow({ Category: 'Groceries' });
const transfer = labelledRow({ Category: '', Transfers: 'Other Account' });
const category = (name: string): Prediction => ({
  kind: 'category',
  category: name,
  source: 'onnx',
});

describe('timeMetrics', () => {
  it('counts a transfer given a spending category as wrong', () => {
    const metrics = timeMetrics(
      [groceries, groceries, transfer, transfer],
      [
        category('Groceries'),
        category('Bills'),
        category('Groceries'),
        { kind: 'transfer', account: 'Other Account', source: 'onnx' },
      ],
    );
    expect(metrics).toEqual({
      rows: 4,
      correct: 2,
      spendingRows: 2,
      spendingCorrect: 1,
      transferRows: 2,
      transfersRecognised: 1,
      transfersAsSpending: 1,
      spendingAsTransfer: 0,
      review: 0,
      sources: { onnx: 4 },
    });
  });

  it('counts spending predicted as a transfer and review', () => {
    const metrics = timeMetrics(
      [groceries, groceries],
      [
        { kind: 'transfer', account: 'Other Account', source: 'onnx' },
        { kind: 'review', source: 'review' },
      ],
    );
    expect(metrics).toEqual(
      expect.objectContaining({
        correct: 0,
        spendingAsTransfer: 1,
        review: 1,
        sources: { onnx: 1, review: 1 },
      }),
    );
  });
});

describe('merchantMetrics', () => {
  it('scores accuracy over answered rows only', () => {
    expect(
      merchantMetrics(
        [groceries, groceries, groceries],
        [category('Groceries'), category('Bills'), { kind: 'review', source: 'review' }],
      ),
    ).toEqual({ rows: 3, answered: 2, correct: 1, review: 1 });
  });
});

describe('byAccount', () => {
  it('applies the metric to each account separately, sorted by name', () => {
    const rows = [
      labelledRow({ Account: 'B' }),
      labelledRow({ Account: 'A' }),
      labelledRow({ Account: 'B' }),
    ];
    const predictions = [category('Groceries'), category('Bills'), category('Bills')];
    const result = byAccount(rows, predictions, merchantMetrics);
    expect(Object.keys(result)).toEqual(['A', 'B']);
    expect(result.B).toEqual({ rows: 2, answered: 2, correct: 1, review: 0 });
  });
});
