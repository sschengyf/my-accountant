import { labelledRow } from '../../test/fixtures/labelled-row';
import { Prediction } from './metrics';
import { sweepRow } from './sweep';

describe('sweepRow', () => {
  it('scores the rows one layer answered and counts its transfer errors', () => {
    const rows = [
      labelledRow({ Category: 'Groceries' }),
      labelledRow({ Category: 'Groceries' }),
      labelledRow({ Category: '', Transfers: 'Mock Savings' }),
      labelledRow({ Category: 'Groceries' }),
      labelledRow({ Category: 'Groceries' }),
    ];
    const predictions: Prediction[] = [
      { kind: 'category', category: 'Groceries', source: 'history' },
      { kind: 'transfer', account: 'Mock Savings', source: 'history' },
      { kind: 'category', category: 'Groceries', source: 'history' },
      { kind: 'category', category: 'Groceries', source: 'onnx' },
      { kind: 'review', source: 'review', reason: 'history-mixed' },
    ];
    expect(sweepRow(0.8, rows, predictions, 'history')).toEqual({
      threshold: 0.8,
      rows: 5,
      answered: 3,
      correct: 1,
      review: 1,
      transferErrors: 2,
    });
  });
});
