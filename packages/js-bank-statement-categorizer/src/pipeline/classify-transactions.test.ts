import { CategoriesConfig } from 'js-bank-statement-core';
import { transaction } from '../../test/fixtures/transaction';
import type { Classifier } from '../classifiers';
import { AccountsConfig } from '../config';
import { FileState } from '../files';
import { History } from '../history';
import { classifyTransactions } from './classify-transactions';
import { PipelineSources } from './sources';

const loaded = <T>(value: T): FileState<T> => ({ status: 'loaded', value });

const sources: PipelineSources = {
  accounts: loaded<AccountsConfig>({
    accounts: [
      { moneyWizName: 'Mock Everyday', bank: 'anz', identifiers: [] },
      { moneyWizName: 'Mock Savings', identifiers: ['savings acct'] },
    ],
  }),
  categories: loaded<CategoriesConfig>({
    categories: [{ name: 'Groceries' }, { name: 'Fuel' }],
    aliases: {},
  }),
  history: loaded<History>({
    version: 1,
    accounts: {
      'Mock Everyday': { 'mock store': { categories: { Groceries: 3 }, transfers: {} } },
    },
  }),
};

const fixedClassifier = (category: string, probability = 0.9) => {
  const calls: string[][] = [];
  const classifier: Classifier = {
    source: 'onnx',
    classify: async (transactions) => {
      calls.push(transactions.map((t) => t.Payee));
      return { ok: true, predictions: transactions.map(() => ({ category, probability })) };
    },
  };
  return { classifier, calls };
};

const statement = { account: 'Mock Everyday', bank: 'anz' as const };

const rows = [
  transaction({ Payee: 'Mock Store' }),
  transaction({ Payee: 'Mock Garage' }),
  transaction({ Payee: 'Transfer', Memo: 'savings acct' }),
  transaction({ Payee: 'Mock Gas' }),
];

describe('classifyTransactions', () => {
  it('runs the layers in order and calls the classifier once for the rest', async () => {
    const { classifier, calls } = fixedClassifier('Fuel');
    const result = await classifyTransactions(rows, statement, sources, classifier);
    expect(result.classifications.map((c) => c.source)).toEqual([
      'history',
      'onnx',
      'account-rule',
      'onnx',
    ]);
    expect(calls).toEqual([['Mock Garage', 'Mock Gas']]);
    expect(result.warnings).toEqual([]);
  });

  it('does not call the classifier when nothing is left', async () => {
    const { classifier, calls } = fixedClassifier('Fuel');
    await classifyTransactions([rows[0]], statement, sources, classifier);
    expect(calls).toEqual([]);
  });

  it('applies the ONNX threshold', async () => {
    const { classifier } = fixedClassifier('Fuel', 0.3);
    const result = await classifyTransactions([rows[1]], statement, sources, classifier, {
      history: 0.8,
      onnx: 0.5,
    });
    expect(result.classifications[0]).toMatchObject({ kind: 'review', reason: 'low-confidence' });
  });

  it('sends everything left to review when the classifier fails, and warns', async () => {
    const classifier: Classifier = {
      source: 'onnx',
      classify: async () => ({ ok: false, error: 'ONNX inference failed' }),
    };
    const result = await classifyTransactions(rows, statement, sources, classifier);
    expect(result.classifications.map((c) => c.source)).toEqual([
      'history',
      'review',
      'account-rule',
      'review',
    ]);
    expect(result.classifications[1]).toMatchObject({ reason: 'classifier-failed' });
    expect(result.warnings).toEqual(['onnx: ONNX inference failed.']);
  });

  it('sends the rows to review when the classifier returns the wrong number of predictions', async () => {
    const classifier: Classifier = {
      source: 'onnx',
      classify: async () => ({ ok: true, predictions: [{ category: 'Fuel', probability: 0.9 }] }),
    };
    const result = await classifyTransactions(rows, statement, sources, classifier);
    expect(result.classifications[1]).toMatchObject({ reason: 'classifier-failed' });
    expect(result.classifications[3]).toMatchObject({ reason: 'classifier-failed' });
    expect(result.warnings).toEqual(['onnx: wrong number of predictions.']);
  });

  it('skips history when history.json is invalid, and warns', async () => {
    const { classifier } = fixedClassifier('Fuel');
    const result = await classifyTransactions(
      rows,
      statement,
      { ...sources, history: { status: 'invalid', error: 'not valid JSON' } },
      classifier,
    );
    expect(result.classifications.map((c) => c.source)).toEqual([
      'onnx',
      'onnx',
      'account-rule',
      'onnx',
    ]);
    expect(result.warnings).toEqual(['history.json invalid (not valid JSON): history skipped.']);
  });

  it('skips account rules and history for an account accounts.json does not list', async () => {
    const { classifier } = fixedClassifier('Fuel');
    const result = await classifyTransactions(
      [rows[0], rows[2]],
      { account: 'Mock Other', bank: 'anz' },
      sources,
      classifier,
    );
    expect(result.classifications.map((c) => c.source)).toEqual(['onnx', 'onnx']);
    expect(result.warnings).toEqual([
      'Account "Mock Other" is not in accounts.json: account rules and history skipped.',
    ]);
  });

  it('still uses history by account name when accounts.json is missing or invalid', async () => {
    const { classifier } = fixedClassifier('Fuel');
    for (const accounts of [
      { status: 'missing' as const },
      { status: 'invalid' as const, error: 'not valid JSON' },
    ]) {
      const result = await classifyTransactions(
        rows,
        statement,
        { ...sources, accounts },
        classifier,
      );
      expect(result.classifications.map((c) => c.source)).toEqual([
        'history',
        'onnx',
        'onnx',
        'onnx',
      ]);
      expect(result.warnings).toHaveLength(1);
    }
  });

  it.each([
    [{ status: 'missing' as const }, 'categories.json missing'],
    [
      { status: 'invalid' as const, error: 'not valid JSON' },
      'categories.json invalid (not valid JSON)',
    ],
  ])('sends every category to review when categories.json is %j', async (categories, warning) => {
    const { classifier } = fixedClassifier('Fuel');
    const result = await classifyTransactions(
      rows,
      statement,
      { ...sources, categories },
      classifier,
    );
    expect(result.classifications.map((c) => c.kind)).toEqual([
      'review',
      'review',
      'transfer',
      'review',
    ]);
    expect(result.warnings).toEqual([`${warning}: categories cannot be checked and go to review.`]);
  });
});
