import fs from 'fs';
import path from 'path';
import {
  historyPath,
  loadHistory,
  serializeHistory,
  writeFileAtomic,
} from 'js-bank-statement-categorizer';
import {
  ledgerPath,
  listAccountDirs,
  rawDir,
  readAccountStatements,
  statementDir,
  writeLabelled,
} from 'js-bank-statement-labeller';
import type { HistoryStore, LedgerStore, StatementStore } from './stores';

// Old ledgers, outside raw/ (AGENTS.md: raw/ holds only statement directories and moneywiz.csv).
export const ledgerBackupDir = (dataDir: string) => path.join(dataDir, 'backups', 'ledger');

export const fileStatementStore = (dataDir: string): StatementStore => ({
  save: (accountDir, fileName, text) => {
    const file = path.join(statementDir(dataDir, accountDir), fileName);
    if (fs.existsSync(file)) return 'exists';
    writeFileAtomic(file, text);
    return 'saved';
  },
  list: () =>
    fs.existsSync(rawDir(dataDir))
      ? listAccountDirs(dataDir).map((accountDir) => ({
          accountDir,
          statements: readAccountStatements(dataDir, accountDir),
        }))
      : [],
});

// Copies `file` into `dir` under `name`, or `name-1`, `name-2`, ... when taken: a backup is never
// overwritten.
function copyToNewFile(file: string, dir: string, name: string): void {
  fs.mkdirSync(dir, { recursive: true });
  const { name: base, ext } = path.parse(name);
  for (let n = 0; ; n++) {
    try {
      fs.copyFileSync(
        file,
        path.join(dir, n === 0 ? name : `${base}-${n}${ext}`),
        fs.constants.COPYFILE_EXCL,
      );
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

export const fileLedgerStore = (dataDir: string): LedgerStore => ({
  read: () => {
    const file = ledgerPath(dataDir);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : undefined;
  },
  // The new ledger is written beside the current one and renamed over it after the backup is
  // made, so raw/moneywiz.csv is never missing, even when a write fails.
  replace: (text, backupName) => {
    const file = ledgerPath(dataDir);
    const next = `${file}.${process.pid}.new`;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
      fs.writeFileSync(next, text);
      if (fs.existsSync(file)) copyToNewFile(file, ledgerBackupDir(dataDir), backupName);
      fs.renameSync(next, file);
    } catch (error) {
      fs.rmSync(next, { force: true });
      throw error;
    }
  },
});

export const fileHistoryStore = (dataDir: string): HistoryStore => ({
  writeLabelled: (accountDir, csv) => writeLabelled(dataDir, accountDir, csv),
  readHistory: () => {
    const state = loadHistory(dataDir);
    return state.status === 'loaded' ? state.value : undefined;
  },
  writeHistory: (history) => writeFileAtomic(historyPath(dataDir), serializeHistory(history)),
});
