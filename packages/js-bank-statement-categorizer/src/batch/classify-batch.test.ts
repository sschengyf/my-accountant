import { CategoriesConfig } from 'js-bank-statement-core';
import { transaction } from '../../test/fixtures/transaction';
import type { Classifier } from '../classifiers';
import { AccountsConfig } from '../config';
import { FileState } from '../files';
import type { PipelineSources } from '../pipeline';
import { classifyBatch } from './classify-batch';

const loaded = <T>(value: T): FileState<T> => ({ status: 'loaded', value });

const accounts = loaded<AccountsConfig>({
  accounts: [
    {
      moneyWizName: 'Mock Everyday',
      bank: 'anz',
      accountNumber: '01-0000-0000001-00',
      identifiers: [],
    },
    {
      moneyWizName: 'Mock Savings',
      bank: 'asb',
      accountNumber: '12-3456-0000002-00',
      identifiers: ['to savings'],
    },
    {
      moneyWizName: 'Mock Bills',
      bank: 'asb',
      accountNumber: '12-3456-0000003-00',
      identifiers: ['to bills'],
    },
  ],
});

const sources: PipelineSources = {
  accounts,
  categories: loaded<CategoriesConfig>({ categories: [{ name: 'Income' }], aliases: {} }),
  history: { status: 'missing' },
};

const income: Classifier = {
  name: 'onnx',
  classify: async (transactions) => ({
    ok: true,
    predictions: transactions.map(() => ({
      source: 'onnx' as const,
      category: 'Income',
      probability: 0.9,
    })),
  }),
};

const everyday = {
  account: 'Mock Everyday',
  bank: 'anz' as const,
  transactions: [transaction({ Payee: 'to savings', Amount: '-50.00' })],
};
const savings = {
  account: 'Mock Savings',
  bank: 'asb' as const,
  transactions: [
    transaction({ Payee: 'Mock Deposit', Amount: '50.00' }),
    transaction({ Payee: 'from bills', Memo: 'to bills', Amount: '20.00' }),
  ],
};

describe('classifyBatch', () => {
  it('classifies each statement, then pairs transfers across the batch', async () => {
    const result = await classifyBatch([everyday, savings], sources, () => ({
      classifier: income,
    }));
    expect(result.decisions).toEqual([
      [
        {
          output: true,
          classification: { kind: 'transfer', account: 'Mock Savings', source: 'account-rule' },
          paired: true,
        },
      ],
      [
        { output: false, from: ['Mock Everyday'], paired: true },
        // From an uploaded account that is not in this batch: still left out.
        { output: false, from: ['Mock Bills'] },
      ],
    ]);
    expect(result.warnings).toEqual(['history.json missing: history skipped.']);
  });

  it('without accounts.json, still runs: rules are skipped and nothing is left out', async () => {
    const result = await classifyBatch(
      [savings],
      { ...sources, accounts: { status: 'missing' } },
      () => ({ classifier: income }),
    );
    expect(result.decisions[0].map((d) => d.output)).toEqual([true, true]);
  });
});
