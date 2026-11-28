import type { History } from 'js-bank-statement-categorizer';
import type { StatementText } from 'js-bank-statement-labeller';

// Where the use cases keep their data. Files in DATA_DIR for now (file-stores.ts); another
// implementation (for example cloud storage) can replace them without changing the use cases.

// Bank statements per account directory (raw/<bank>-<account slug>/).
export interface StatementStore {
  // Writes the file unless one with that name exists (names are derived from the content).
  save(accountDir: string, fileName: string, text: string): 'saved' | 'exists';
  list(): { accountDir: string; statements: StatementText[] }[];
}

// The MoneyWiz export of all accounts (raw/moneywiz.csv).
export interface LedgerStore {
  read(): string | undefined;
  // Moves the current ledger, if any, to a backup with the given name, then writes the new one.
  replace(text: string, backupName: string): void;
}

// What is derived from the statements and the ledger: labelled files and history.json.
export interface HistoryStore {
  writeLabelled(accountDir: string, csv: string): void;
  readHistory(): History | undefined;
  writeHistory(history: History): void;
}
