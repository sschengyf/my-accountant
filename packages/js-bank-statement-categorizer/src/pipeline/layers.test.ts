import { transaction } from '../../test/fixtures/transaction';
import { review } from './classification';
import { combineOpinions, decideBeforeClassifier, fromClassifier, LayerContext } from './layers';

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
    expect(
      fromClassifier(
        { source: 'onnx' as const, category: 'Groceries', probability: 0.5 },
        categories,
        0.5,
      ),
    ).toEqual({
      kind: 'category',
      category: 'Groceries',
      source: 'onnx',
    });
  });

  it('normalises the category first', () => {
    expect(
      fromClassifier(
        { source: 'onnx' as const, category: 'Social ► Donation', probability: 1 },
        categories,
        0,
      ),
    ).toMatchObject({
      category: 'Social > Donation',
    });
  });

  it('sends a low probability to review with the suggestion', () => {
    expect(
      fromClassifier(
        { source: 'onnx' as const, category: 'Groceries', probability: 0.4 },
        categories,
        0.5,
      ),
    ).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'low-confidence',
      suggestion: { kind: 'category', category: 'Groceries', share: 0.4, from: 'onnx' },
    });
  });

  it('accepts a confident LLM answer and sends an unsure one to review without a share', () => {
    expect(
      fromClassifier({ source: 'llm', category: 'Groceries', confident: true }, categories, 0.9),
    ).toEqual({ kind: 'category', category: 'Groceries', source: 'llm' });
    expect(
      fromClassifier({ source: 'llm', category: 'Groceries', confident: false }, categories, 0),
    ).toEqual({
      kind: 'review',
      source: 'review',
      reason: 'low-confidence',
      suggestion: { kind: 'category', category: 'Groceries', from: 'llm', unsure: true },
    });
    expect(
      fromClassifier({ source: 'llm', category: 'Made Up', confident: true }, categories, 0),
    ).toMatchObject({
      reason: 'invalid-category',
      suggestion: { category: 'Made Up', from: 'llm' },
    });
  });

  it('sends an unknown category to review', () => {
    expect(
      fromClassifier(
        { source: 'onnx' as const, category: 'Made Up', probability: 0.9 },
        categories,
        0,
      ),
    ).toMatchObject({
      reason: 'invalid-category',
    });
  });
});

describe('combineOpinions', () => {
  const onnx = (category: string, probability: number) => ({
    source: 'onnx' as const,
    category,
    probability,
  });
  const llm = (category: string, confident = true) => ({
    source: 'llm' as const,
    category,
    confident,
  });
  const combine = (
    first: ReturnType<typeof onnx> | undefined,
    second: ReturnType<typeof llm> | undefined,
  ) => combineOpinions(first, second, categories, 0.5);
  const fromOnnx = (category: string, share: number) => ({
    kind: 'category' as const,
    category,
    share,
    from: 'onnx' as const,
  });
  const fromLlm = (category: string, unsure?: true) => ({
    kind: 'category' as const,
    category,
    from: 'llm' as const,
    ...(unsure && { unsure }),
  });

  it('keeps a sure ONNX answer when the LLM agrees, is unsure or has no answer', () => {
    const accepted = { kind: 'category', category: 'Groceries', source: 'onnx' };
    expect(combine(onnx('Groceries', 0.9), llm('Groceries'))).toEqual(accepted);
    expect(combine(onnx('Groceries', 0.9), llm('Dining', false))).toEqual(accepted);
    expect(combine(onnx('Groceries', 0.9), undefined)).toEqual(accepted);
    expect(combine(onnx('Groceries', 0.9), llm('Made Up'))).toEqual(accepted);
  });

  it('sends a sure ONNX answer to review when the LLM confidently names another category', () => {
    expect(combine(onnx('Dining', 0.6), llm('Groceries'))).toEqual(
      review('classifiers-disagree', fromLlm('Groceries'), fromOnnx('Dining', 0.6)),
    );
  });

  it('takes an unsure ONNX answer when the LLM confidently names the same category', () => {
    expect(combine(onnx('Groceries', 0.3), llm('Groceries'))).toEqual({
      kind: 'category',
      category: 'Groceries',
      source: 'llm',
    });
    // Compared after normalisation.
    expect(combine(onnx('Social > Donation', 0.3), llm('Donation'))).toMatchObject({
      kind: 'category',
      category: 'Social > Donation',
    });
  });

  it('sends anything else to review with both suggestions, the LLM first', () => {
    expect(combine(onnx('Groceries', 0.3), llm('Dining'))).toEqual(
      review('low-confidence', fromLlm('Dining'), fromOnnx('Groceries', 0.3)),
    );
    expect(combine(onnx('Groceries', 0.3), llm('Groceries', false))).toEqual(
      review('low-confidence', fromLlm('Groceries', true), fromOnnx('Groceries', 0.3)),
    );
  });

  it("keeps ONNX's reason when it has no valid answer, and suggests only the LLM", () => {
    expect(combine(undefined, llm('Groceries'))).toEqual(
      review('classifier-failed', fromLlm('Groceries')),
    );
    expect(combine(onnx('Made Up', 0.9), llm('Groceries'))).toEqual(
      review('invalid-category', fromLlm('Groceries')),
    );
  });

  it('is ONNX alone without a valid LLM answer', () => {
    expect(combine(onnx('Groceries', 0.3), undefined)).toEqual(
      fromClassifier(onnx('Groceries', 0.3), categories, 0.5),
    );
    expect(combine(onnx('Groceries', 0.3), llm('Made Up'))).toMatchObject({
      reason: 'low-confidence',
      suggestion: { from: 'onnx' },
    });
    expect(combine(undefined, undefined)).toEqual(review('classifier-failed'));
  });
});
