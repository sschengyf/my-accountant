import type { CategoriesConfig } from 'js-bank-statement-core';
import type { FileState, History } from 'js-bank-statement-categorizer';
import { anzStatement, ledger } from '../../test/fixtures';
import {
  memoryHistoryStore,
  memoryLedgerStore,
  memoryStatementStore,
} from '../../test/memory-stores';
import { NOT_IN_LEDGER, refreshHistory, RefreshHistoryDeps } from './refresh-history';

const categories: FileState<CategoriesConfig> = {
  status: 'loaded',
  value: { categories: [{ name: 'Groceries' }, { name: 'Dining' }], aliases: {} },
};

const statement = anzStatement(
  'Eft-Pos,Mock Store,,,,-11.00,10/11/2026,,',
  'Eft-Pos,Mock Cafe,,,,-5.00,12/11/2026,,',
);

const newLedger = ledger(
  ['ANZ Mock', 'Groceries', '2026/11/10', '-11.00'],
  ['ANZ Mock', 'Dining', '2026/11/12', '-5.00'],
);

const oldHistory: History = { version: 1, accounts: {} };

function setup(overrides: Partial<RefreshHistoryDeps> = {}) {
  const ledgerStore = memoryLedgerStore(ledger(['ANZ Mock', 'Groceries', '2026/11/10', '-1.00']));
  const statements = memoryStatementStore({ 'anz-mock': [{ name: 'a.csv', text: statement }] });
  const history = memoryHistoryStore(oldHistory);
  const deps: RefreshHistoryDeps = {
    ledger: ledgerStore.store,
    statements: statements.store,
    history: history.store,
    loadCategories: () => categories,
    now: () => new Date('2026-11-28T09:30:15.123Z'),
    ...overrides,
  };
  return { deps, ledger: ledgerStore.state, history: history.state };
}

describe('refreshHistory', () => {
  it('backs up and replaces the ledger, labels every account and rebuilds the history', () => {
    const { deps, ledger: ledgerState, history } = setup();
    const result = refreshHistory(newLedger, deps);

    expect(result).toEqual({
      ok: true,
      accounts: [
        { accountDir: 'anz-mock', summary: expect.objectContaining({ exact: 2, unmatched: 0 }) },
      ],
      history: {
        before: { accounts: 0, merchants: 0, rows: 0 },
        after: { accounts: 1, merchants: 2, rows: 2 },
      },
    });
    expect(ledgerState.current).toBe(newLedger);
    expect(ledgerState.backups.map((backup) => backup.name)).toEqual([
      'moneywiz-20261128-093015Z.csv',
    ]);
    expect(history.labelled.has('anz-mock')).toBe(true);
    expect(history.history?.accounts['ANZ Mock']).toEqual({
      'mock cafe': { categories: { Dining: 1 }, transfers: {} },
      'mock store': { categories: { Groceries: 1 }, transfers: {} },
    });
  });

  it('changes nothing when the ledger is invalid', () => {
    const { deps, ledger: ledgerState, history } = setup();
    const result = refreshHistory(ledger(['ANZ Mock', 'Groceries', '2026/11/15', '-1.00']), deps);
    expect(result).toEqual({
      ok: false,
      reason: 'invalid',
      error:
        'ANZ Mock starts on 2026/11/15 in the ledger, on 2026/11/10 in the current one. Export all dates.',
    });
    expect(ledgerState.backups).toEqual([]);
    expect(history.labelled.size).toBe(0);
    expect(history.history).toBe(oldHistory);
  });

  it('changes nothing without a valid categories.json', () => {
    const { deps, ledger: ledgerState } = setup({ loadCategories: () => ({ status: 'missing' }) });
    expect(refreshHistory(newLedger, deps)).toEqual({
      ok: false,
      reason: 'invalid',
      error: 'categories.json is missing: the history cannot be built.',
    });
    expect(ledgerState.backups).toEqual([]);
  });

  it('changes nothing when an account cannot be labelled, and says which', () => {
    const statements = memoryStatementStore({
      'anz-mock': [{ name: 'a.csv', text: statement }],
      'anz-other': [{ name: 'b.csv', text: 'not,a,statement' }],
    });
    const twoAccounts = ledger(
      ['ANZ Mock', 'Groceries', '2026/11/10', '-11.00'],
      ['ANZ Other', 'Dining', '2026/11/12', '-5.00'],
    );
    const { deps, ledger: ledgerState, history } = setup({ statements: statements.store });
    const before = ledgerState.current;
    const result = refreshHistory(twoAccounts, deps);
    expect(result).toEqual({
      ok: false,
      reason: 'not-updated',
      error: 'Nothing changed: 1 account(s) could not be labelled.',
      accounts: [
        { accountDir: 'anz-mock', summary: expect.objectContaining({ exact: 1 }) },
        { accountDir: 'anz-other', error: expect.stringMatching(/^Statement 1 of 1/) },
      ],
    });
    expect(ledgerState.current).toBe(before);
    expect(ledgerState.backups).toEqual([]);
    expect(history.labelled.size).toBe(0);
    expect(history.history).toBe(oldHistory);
  });

  it('leaves out statements of an account the ledger does not have yet', () => {
    const statements = memoryStatementStore({
      'anz-mock': [{ name: 'a.csv', text: statement }],
      'anz-new': [{ name: 'b.csv', text: statement }],
    });
    const { deps, history } = setup({ statements: statements.store });
    const result = refreshHistory(newLedger, deps);
    expect(result).toMatchObject({
      ok: true,
      accounts: [{ accountDir: 'anz-mock' }, { accountDir: 'anz-new', skipped: NOT_IN_LEDGER }],
    });
    expect([...history.labelled.keys()]).toEqual(['anz-mock']);
  });

  it('changes nothing when no account in raw/ is in the ledger, or raw/ is empty', () => {
    const { deps: unknown, history } = setup({
      statements: memoryStatementStore({ 'anz-new': [{ name: 'b.csv', text: statement }] }).store,
    });
    expect(refreshHistory(newLedger, unknown)).toMatchObject({
      ok: false,
      reason: 'not-updated',
      error: 'Nothing changed: no account in raw/ is in the ledger.',
    });
    expect(history.history).toBe(oldHistory);

    const { deps: empty } = setup({ statements: memoryStatementStore().store });
    expect(refreshHistory(newLedger, empty)).toEqual({
      ok: false,
      reason: 'invalid',
      error: 'No statements under raw/: nothing to label.',
    });
  });

  it('changes nothing when a category is not in categories.json', () => {
    const {
      deps,
      ledger: ledgerState,
      history,
    } = setup({
      loadCategories: () => ({
        status: 'loaded',
        value: { categories: [{ name: 'Groceries' }], aliases: {} },
      }),
    });
    expect(refreshHistory(newLedger, deps)).toMatchObject({
      ok: false,
      reason: 'not-updated',
      error: 'Nothing changed: Categories not in categories.json: Dining.',
    });
    expect(ledgerState.backups).toEqual([]);
    expect(history.history).toBe(oldHistory);
  });
});
