import type { Classification, ReviewReason, Suggestion } from '../pipeline';
import { ClassifiedStatement, decideTransfers } from './decide-transfers';

const uploaded = new Set(['Mock Everyday', 'Mock Savings', 'Mock Bills']);

const transfer = (account: string, source: 'account-rule' | 'history' = 'account-rule') =>
  ({ kind: 'transfer', account, source }) as const;
const groceries: Classification = { kind: 'category', category: 'Groceries', source: 'onnx' };
const income: Classification = { kind: 'category', category: 'Income', source: 'history' };

type Row = [date: string, amount: string, classification: Classification];
const statement = (account: string, ...rows: Row[]): ClassifiedStatement => ({
  account,
  transactions: rows.map(([Date, Amount]) => ({ Date, Amount })),
  classifications: rows.map(([, , classification]) => classification),
});

const review = (reason: ReviewReason, suggestion: Suggestion): Classification => ({
  kind: 'review',
  source: 'review',
  reason,
  suggestion,
});

const decide = (...batch: ClassifiedStatement[]) => decideTransfers(batch, uploaded);

describe('decideTransfers', () => {
  it('outputs an outgoing transfer as it is when the other side is not in the batch', () => {
    const [[out]] = decide(
      statement('Mock Everyday', ['2026/11/10', '-50.00', transfer('Mock Savings')]),
    );
    expect(out).toEqual({ output: true, classification: transfer('Mock Savings') });
  });

  it('outputs a possible outgoing transfer with several candidates as review', () => {
    const multiple = review('rule-multiple-accounts', {
      kind: 'transfer',
      accounts: ['Mock Bills', 'Mock Savings'],
    });
    const [[out]] = decide(statement('Mock Everyday', ['2026/11/10', '-50.00', multiple]));
    expect(out).toEqual({ output: true, classification: multiple });
  });

  it('leaves out an incoming transfer from an uploaded account, by rule or history', () => {
    const [[byRule, byHistory]] = decide(
      statement(
        'Mock Savings',
        ['2026/11/10', '50.00', transfer('Mock Everyday')],
        ['2026/11/11', '60.00', transfer('Mock Bills', 'history')],
      ),
    );
    expect(byRule).toEqual({ output: false, from: ['Mock Everyday'] });
    expect(byHistory).toEqual({ output: false, from: ['Mock Bills'] });
  });

  it('leaves out an incoming transfer whose rules hit only uploaded accounts', () => {
    const multiple = review('rule-multiple-accounts', {
      kind: 'transfer',
      accounts: ['Mock Bills', 'Mock Everyday'],
    });
    const [[incoming]] = decide(statement('Mock Savings', ['2026/11/10', '50.00', multiple]));
    expect(incoming).toEqual({ output: false, from: ['Mock Bills', 'Mock Everyday'] });
  });

  it('outputs an incoming transfer as review when its rules hit an uploaded account and a broker', () => {
    const mixed = review('rule-multiple-accounts', {
      kind: 'transfer',
      accounts: ['Mock Broker', 'Mock Everyday'],
    });
    const [[incoming]] = decide(statement('Mock Savings', ['2026/11/10', '50.00', mixed]));
    expect(incoming).toEqual({ output: true, classification: mixed });
  });

  it('outputs an incoming transfer from an account that is not uploaded', () => {
    const [[incoming]] = decide(
      statement('Mock Savings', ['2026/11/10', '50.00', transfer('Mock Broker')]),
    );
    expect(incoming).toEqual({ output: true, classification: transfer('Mock Broker') });
  });

  it('outputs an incoming history transfer in review even when it names an uploaded account', () => {
    const single = review('history-single-transfer', {
      kind: 'transfer',
      accounts: ['Mock Everyday'],
    });
    const [[incoming]] = decide(statement('Mock Savings', ['2026/11/10', '50.00', single]));
    expect(incoming).toEqual({ output: true, classification: single });
  });

  it('pairs when only the outgoing side is known, leaving out the incoming one', () => {
    const [[out], [incoming]] = decide(
      statement('Mock Everyday', ['2026/11/10', '-50.00', transfer('Mock Savings')]),
      statement('Mock Savings', ['2026/11/12', '50.00', income]),
    );
    expect(out).toEqual({ output: true, classification: transfer('Mock Savings'), paired: true });
    expect(incoming).toEqual({ output: false, from: ['Mock Everyday'], paired: true });
  });

  it('pairs when only the incoming side is known, making the outgoing one a transfer', () => {
    const [[out], [incoming]] = decide(
      statement('Mock Everyday', ['2026/11/10', '-50.00', groceries]),
      statement('Mock Savings', ['2026/11/10', '50.00', transfer('Mock Everyday')]),
    );
    expect(out).toEqual({
      output: true,
      classification: { kind: 'transfer', account: 'Mock Savings', source: 'pairing' },
      paired: true,
    });
    expect(incoming).toEqual({ output: false, from: ['Mock Everyday'], paired: true });
  });

  it('pairs a review that names the other account, and replaces a different transfer account', () => {
    const multiple = review('rule-multiple-accounts', {
      kind: 'transfer',
      accounts: ['Mock Bills', 'Mock Savings'],
    });
    const [[out]] = decide(
      statement('Mock Everyday', ['2026/11/10', '-50.00', multiple]),
      statement('Mock Savings', ['2026/11/10', '50.00', income]),
    );
    expect(out).toMatchObject({ classification: { account: 'Mock Savings', source: 'pairing' } });
  });

  it('does not pair different amounts, the same direction, more than 3 days or unknown sides', () => {
    const [[a, b, c], [d, e, f, g]] = decide(
      statement(
        'Mock Everyday',
        ['2026/11/10', '-50.00', transfer('Mock Savings')],
        ['2026/11/10', '-70.00', transfer('Mock Savings')],
        ['2026/11/10', '-80.00', groceries],
      ),
      statement(
        'Mock Savings',
        ['2026/11/10', '50.01', income],
        ['2026/11/10', '-70.00', income],
        ['2026/11/14', '70.00', income],
        ['2026/11/10', '80.00', income],
      ),
    );
    [a, b, c, d, e, f, g].forEach((decision) => expect(decision).not.toHaveProperty('paired'));
  });

  it('pairs same-day equal amounts one to one, nearest date first', () => {
    const [[first, second], incoming] = decide(
      statement(
        'Mock Everyday',
        ['2026/11/10', '-50.00', transfer('Mock Savings')],
        ['2026/11/11', '-50.00', transfer('Mock Savings')],
      ),
      statement(
        'Mock Savings',
        ['2026/11/11', '50.00', income],
        ['2026/11/10', '50.00', income],
        ['2026/11/10', '50.00', income],
      ),
    );
    expect([first.paired, second.paired]).toEqual([true, true]);
    expect(incoming.map((d) => d.output)).toEqual([false, false, true]);
  });

  it('does not pair when the nearest candidates are in different accounts', () => {
    const multiple = review('rule-multiple-accounts', {
      kind: 'transfer',
      accounts: ['Mock Bills', 'Mock Savings'],
    });
    const [[out], [savings], [bills]] = decide(
      statement('Mock Everyday', ['2026/11/10', '-50.00', multiple]),
      statement('Mock Savings', ['2026/11/10', '50.00', income]),
      statement('Mock Bills', ['2026/11/10', '50.00', income]),
    );
    expect(out).toEqual({ output: true, classification: multiple });
    expect(savings).toEqual({ output: true, classification: income });
    expect(bills).toEqual({ output: true, classification: income });
  });

  it('outputs spending, income and zero amounts unchanged', () => {
    const [[spend, earn, zero]] = decide(
      statement(
        'Mock Everyday',
        ['2026/11/10', '-5.00', groceries],
        ['2026/11/10', '5.00', income],
        ['2026/11/10', '0.00', transfer('Mock Savings')],
      ),
    );
    expect(spend).toEqual({ output: true, classification: groceries });
    expect(earn).toEqual({ output: true, classification: income });
    expect(zero).toEqual({ output: true, classification: transfer('Mock Savings') });
  });

  it('takes the earliest of equal candidates, so a later outgoing row still pairs', () => {
    const [outgoing, incoming] = decide(
      statement(
        'Mock Everyday',
        ['2026/11/10', '-50.00', transfer('Mock Savings')],
        ['2026/11/13', '-50.00', transfer('Mock Savings')],
      ),
      statement(
        'Mock Savings',
        ['2026/11/14', '50.00', income],
        ['2026/11/12', '50.00', income],
        ['2026/11/08', '50.00', income],
      ),
    );
    expect(outgoing.map((d) => d.paired)).toEqual([true, true]);
    expect(incoming.map((d) => d.output)).toEqual([true, false, false]);
  });

  it('pairs nearer dates first, so an earlier row does not take a later row’s only partner', () => {
    const [outgoing, incoming] = decide(
      statement(
        'Mock Everyday',
        ['2026/11/10', '-50.00', transfer('Mock Savings')],
        ['2026/11/13', '-50.00', transfer('Mock Savings')],
      ),
      statement('Mock Savings', ['2026/11/13', '50.00', income]),
    );
    expect(outgoing.map((d) => d.paired ?? false)).toEqual([false, true]);
    expect(incoming).toEqual([{ output: false, from: ['Mock Everyday'], paired: true }]);
  });

  it('never replaces a decided transfer with another account', () => {
    const [[out], [incoming]] = decide(
      statement('Mock Everyday', ['2026/11/10', '-50.00', transfer('Mock Bills')]),
      statement('Mock Savings', ['2026/11/10', '50.00', transfer('Mock Everyday', 'history')]),
    );
    expect(out).toEqual({ output: true, classification: transfer('Mock Bills') });
    expect(incoming).toEqual({ output: false, from: ['Mock Everyday'] });
  });

  it('sends incoming transfers to review when the uploaded accounts are unknown', () => {
    const [[incoming, earned]] = decideTransfers(
      [
        statement(
          'Mock Savings',
          ['2026/11/10', '50.00', transfer('Mock Everyday', 'history')],
          ['2026/11/10', '5.00', income],
        ),
      ],
      undefined,
    );
    expect(incoming).toEqual({
      output: true,
      classification: review('uploaded-accounts-unknown', {
        kind: 'transfer',
        accounts: ['Mock Everyday'],
      }),
    });
    expect(earned).toEqual({ output: true, classification: income });
  });
});
