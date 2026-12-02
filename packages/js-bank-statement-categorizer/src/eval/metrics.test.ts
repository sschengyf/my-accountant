import { labelledRow } from '../../test/fixtures/labelled-row';
import { byAccount, merchantMetrics, Prediction, timeMetrics } from './metrics';

const groceries = labelledRow({ Category: 'Groceries' });
const transfer = labelledRow({ Category: '', Transfers: 'Other Account', 'Tran Type': 'Transfer' });
const otherTransfer = labelledRow({
  Category: '',
  Transfers: 'Other Account',
  'Tran Type': 'Payment',
});
const category = (name: string, source: 'onnx' | 'history' = 'onnx'): Prediction => ({
  kind: 'category',
  category: name,
  source,
});
const reviewed: Prediction = { kind: 'review', source: 'review', reason: 'low-confidence' };
const metrics = timeMetrics((s) => s['Tran Type'] === 'Transfer');

describe('timeMetrics', () => {
  it('scores transfers by account and splits transfers given a category by Tran Type', () => {
    const result = metrics(
      [groceries, groceries, transfer, otherTransfer, transfer, transfer],
      [
        category('Groceries', 'history'),
        category('Bills'),
        category('Groceries'),
        category('Groceries'),
        { kind: 'transfer', account: 'Other Account', source: 'account-rule' },
        { kind: 'transfer', account: 'Third Account', source: 'history', historyRows: 1 },
      ],
    );
    expect(result).toEqual({
      rows: 6,
      correct: 2,
      spendingRows: 2,
      spendingCorrect: 1,
      transferRows: 4,
      transfersRecognised: 1,
      transfersWrongAccount: 1,
      transfersAsSpending: 2,
      transfersAsSpendingTransferOnly: 1,
      spendingAsTransfer: 0,
      review: 0,
      reviewReasons: {},
      sources: {
        'account-rule': { rows: 1, correct: 1 },
        history: { rows: 2, correct: 1 },
        onnx: { rows: 3, correct: 0 },
      },
      historySingleRow: { rows: 1, correct: 0 },
    });
  });

  it('counts review as wrong, by reason, and spending predicted as a transfer', () => {
    const result = metrics(
      [groceries, groceries, groceries],
      [
        { kind: 'transfer', account: 'Other Account', source: 'history' },
        reviewed,
        { kind: 'review', source: 'review', reason: 'history-mixed' },
      ],
    );
    expect(result).toMatchObject({
      correct: 0,
      spendingAsTransfer: 1,
      review: 2,
      reviewReasons: { 'low-confidence': 1, 'history-mixed': 1 },
      sources: { history: { rows: 1, correct: 0 }, review: { rows: 2, correct: 0 } },
    });
  });
});

describe('merchantMetrics', () => {
  it('scores accuracy over answered rows only', () => {
    expect(
      merchantMetrics(
        [groceries, groceries, groceries],
        [category('Groceries'), category('Bills'), reviewed],
      ),
    ).toEqual({ rows: 3, answered: 2, correct: 1, review: 1, suggestionCorrect: 0 });
  });

  it('counts review rows whose suggested category is right', () => {
    const suggesting = (suggested: string, alternative?: string): Prediction => ({
      kind: 'review',
      source: 'review',
      reason: 'low-confidence',
      suggestion: { kind: 'category', category: suggested, from: 'llm' },
      ...(alternative && {
        alternative: { kind: 'category', category: alternative, share: 0.6, from: 'onnx' },
      }),
    });
    const withAlternative = suggesting('Bills', 'Groceries');
    expect(
      merchantMetrics(
        [groceries, groceries, groceries],
        [suggesting('Groceries'), suggesting('Bills'), withAlternative],
      ),
    ).toMatchObject({ review: 3, suggestionCorrect: 2 });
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
    expect(result.B).toEqual({ rows: 2, answered: 2, correct: 1, review: 0, suggestionCorrect: 0 });
  });
});
