import type { History } from 'js-bank-statement-categorizer';
import type { StatementText } from 'js-bank-statement-labeller';
import type { HistoryStore, LedgerStore, StatementStore } from '../src/storage';

// In-memory stores for use-case tests: the same contracts as the file stores, state in plain
// fields the test can inspect.

export const memoryStatementStore = (initial: Record<string, StatementText[]> = {}) => {
  const dirs = new Map(Object.entries(initial).map(([dir, files]) => [dir, [...files]]));
  const store: StatementStore = {
    save: (accountDir, fileName, text) => {
      const files = dirs.get(accountDir) ?? [];
      if (files.some((file) => file.name === fileName)) return 'exists';
      dirs.set(accountDir, [...files, { name: fileName, text }]);
      return 'saved';
    },
    list: () =>
      [...dirs.keys()].sort().map((accountDir) => ({
        accountDir,
        statements: [...(dirs.get(accountDir) ?? [])].sort((a, b) => (a.name < b.name ? -1 : 1)),
      })),
  };
  return { store, dirs };
};

export const memoryLedgerStore = (initial?: string) => {
  const state = { current: initial, backups: [] as { name: string; text: string }[] };
  const store: LedgerStore = {
    read: () => state.current,
    // Like the file store, a backup never replaces an earlier one with the same name.
    replace: (text, backupName) => {
      if (state.current !== undefined) {
        const taken = state.backups.filter((b) =>
          b.name.startsWith(backupName.replace('.csv', '')),
        );
        const name =
          taken.length === 0 ? backupName : backupName.replace('.csv', `-${taken.length}.csv`);
        state.backups.push({ name, text: state.current });
      }
      state.current = text;
    },
  };
  return { store, state };
};

export const memoryHistoryStore = (initial?: History) => {
  const state = { history: initial, labelled: new Map<string, string>() };
  const store: HistoryStore = {
    writeLabelled: (accountDir, csv) => void state.labelled.set(accountDir, csv),
    readHistory: () => state.history,
    writeHistory: (history) => {
      state.history = history;
    },
  };
  return { store, state };
};
