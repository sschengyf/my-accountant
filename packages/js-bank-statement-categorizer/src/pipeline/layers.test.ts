import { transaction } from '../../test/fixtures/transaction';
import { decideBeforeClassifier, fromClassifier, LayerContext } from './layers';

const categories = {
  categories: [{ name: 'Groceries' }, { name: 'Dining' }, { name: 'Social > Donation' }],
  aliases: { Donation: 'Social > Donation' },
};

const history = {
  accounts: {
    'Mock Everyday': {
      'mock store': { categories: { Groceries: 5 }, transfers: {} },
      'mock charity': { categories: { Donation: 2 }, transfers: {} },
      'mock retired': { categories: { 'Old Category': 3 }, transfers: {} },
      'mock cafe': { categories: { Dining: 3, Groceries: 2 }, transfers: {} },
      'to savings': { categories: {}, transfers: { 'Mock Savings': 4 } },
      'mock pay': { categories: {}, transfers: { 'Mock Savings': 1, 'Mock Broker': 1 } },
      'mock once': { categories: {}, transfers: { 'Mock Savings': 1 } },
      'mock renamed': { categories: {}, transfers: { 'Old Savings': 3 } },
    },
  },
};

const context: LayerContext = {
  account: 'Mock Everyday',
  bank: 'anz',
  accounts: [
    { moneyWizName: 'Mock Savings', identifiers: ['savings acct'] },
    { moneyWizName: 'Mock Broker', identifiers: ['mock broker'] },
  ],
  history,
  categories,
  historyThreshold: 0.8,
};

const decide = (overrides: Parameters<typeof transaction>[0], ctx: Partial<LayerContext> = {}) =>
  decideBeforeClassifier(transaction(overrides), { ...context, ...ctx });

describe('decideBeforeClassifier', () => {
  const interest = { 'Tran Type': 'INT', Payee: 'savings acct', Amount: '1.23' };
  const withInterest = {
    ...categories,
    categories: [...categories.categories, { name: 'Interest' }],
  };

  it('takes interest before account rules and history', () => {
    expect(decide(interest, { categories: withInterest })).toEqual({
      kind: 'category',
      category: 'Interest',
      source: 'bank-rule',
    });
  });

  it('checks the interest and tax categories against categories.json', () => {
    expect(decide(interest)).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'invalid-category',
      suggestion: { kind: 'category', category: 'Interest', share: 1, from: 'bank-rule' },
    });
    expect(decide(interest, { categories: undefined })).toMatchObject({
      reason: 'no-categories',
    });
  });

  it('takes a transfer from one matching account rule before history', () => {
    expect(decide({ Payee: 'Mock Store', Memo: 'savings acct' })).toEqual({
      kind: 'transfer',
      account: 'Mock Savings',
      source: 'account-rule',
    });
  });

  it('sends several matching account rules to review with the candidates', () => {
    expect(decide({ Payee: 'savings acct', Memo: 'mock broker' })).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'rule-multiple-accounts',
      suggestion: { kind: 'transfer', accounts: ['Mock Broker', 'Mock Savings'] },
    });
  });

  it('uses history for categories and transfers', () => {
    expect(decide({ Payee: 'Mock Store 12' })).toEqual({
      kind: 'category',
      category: 'Groceries',
      source: 'history',
      historyRows: 5,
    });
    expect(decide({ Payee: 'To Savings' })).toEqual({
      kind: 'transfer',
      account: 'Mock Savings',
      source: 'history',
      historyRows: 4,
    });
  });

  it('normalises history categories with the current aliases', () => {
    expect(decide({ Payee: 'Mock Charity' })).toMatchObject({ category: 'Social > Donation' });
  });

  it('sends a history category no longer in categories.json to review', () => {
    expect(decide({ Payee: 'Mock Retired' })).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'invalid-category',
      suggestion: { kind: 'category', category: 'Old Category', share: 1, from: 'history' },
    });
  });

  it('sends inconsistent history to review with a suggestion', () => {
    expect(decide({ Payee: 'Mock Cafe' })).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'history-mixed',
      suggestion: { kind: 'category', category: 'Dining', share: 0.6, from: 'history' },
    });
    expect(decide({ Payee: 'Mock Pay' })).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'history-transfer-mixed',
      suggestion: { kind: 'transfer', accounts: ['Mock Broker', 'Mock Savings'] },
    });
  });

  it('sends an unseen transaction with a transfer-only Tran Type to review', () => {
    expect(decide({ Payee: 'Mock New', 'Tran Type': 'Transfer' })).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'possible-transfer',
    });
    expect(decide({ Payee: 'Mock New', 'Tran Type': 'TFR OUT' }, { bank: 'asb' })).toMatchObject({
      reason: 'possible-transfer',
    });
  });

  it('lets history decide a transfer-only Tran Type it has seen', () => {
    expect(decide({ Payee: 'To Savings', 'Tran Type': 'Transfer' })).toMatchObject({
      kind: 'transfer',
      source: 'history',
    });
  });

  it('sends a history category for a transfer-only Tran Type to review with the suggestion', () => {
    expect(decide({ Payee: 'Mock Store', 'Tran Type': 'Transfer' })).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'possible-transfer',
      suggestion: { kind: 'category', category: 'Groceries', share: 1, from: 'history' },
    });
  });

  it('sends a history transfer seen only once to review with the account', () => {
    expect(decide({ Payee: 'Mock Once' })).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'history-single-transfer',
      suggestion: { kind: 'transfer', accounts: ['Mock Savings'] },
    });
  });

  it('sends a history transfer to an account not in accounts.json to review', () => {
    expect(decide({ Payee: 'Mock Renamed' })).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'history-unknown-account',
      suggestion: { kind: 'transfer', accounts: ['Old Savings'] },
    });
    // Without accounts.json the account cannot be checked, so history decides.
    expect(decide({ Payee: 'Mock Renamed' }, { accounts: undefined })).toMatchObject({
      kind: 'transfer',
      account: 'Old Savings',
    });
  });

  it('leaves unseen transactions, and those with an empty merchant key, to the classifier', () => {
    expect(decide({ Payee: 'Mock New' })).toBeUndefined();
    expect(decide({ Payee: '1234' })).toBeUndefined();
  });

  it('skips layers whose files are unavailable', () => {
    expect(decide({ Memo: 'savings acct' }, { accounts: undefined })).toMatchObject({
      source: 'history',
    });
    expect(decide({ Payee: 'Mock Store' }, { history: undefined })).toBeUndefined();
    expect(decide({ Payee: 'Mock Store' }, { categories: undefined })).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'no-categories',
      suggestion: { kind: 'category', category: 'Groceries', share: 1, from: 'history' },
    });
  });
});

describe('fromClassifier', () => {
  it('accepts a known category at or above the threshold', () => {
    expect(fromClassifier({ category: 'Groceries', probability: 0.5 }, categories, 0.5)).toEqual({
      kind: 'category',
      category: 'Groceries',
      source: 'onnx',
    });
  });

  it('normalises the category first', () => {
    expect(
      fromClassifier({ category: 'Social ► Donation', probability: 1 }, categories, 0),
    ).toMatchObject({
      category: 'Social > Donation',
    });
  });

  it('sends a low probability to review with the suggestion', () => {
    expect(fromClassifier({ category: 'Groceries', probability: 0.4 }, categories, 0.5)).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'low-confidence',
      suggestion: { kind: 'category', category: 'Groceries', share: 0.4, from: 'onnx' },
    });
  });

  it('sends an unknown category to review', () => {
    expect(fromClassifier({ category: 'Made Up', probability: 0.9 }, categories, 0)).toMatchObject({
      reason: 'invalid-category',
    });
  });
});
