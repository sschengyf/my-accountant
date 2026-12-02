import { accountSlug, CategoriesConfig, isBank } from 'js-bank-statement-core';
import {
  BankFile,
  FileState,
  historyFromLabelled,
  historyStats,
} from 'js-bank-statement-categorizer';
import { labelAccount, StatementText, Summary } from 'js-bank-statement-labeller';
import type { HistoryStore, LedgerStore, StatementStore } from '../storage';
import { Ledger, validateLedger } from './validate-ledger';

export type RefreshHistoryDeps = {
  ledger: LedgerStore;
  statements: StatementStore;
  history: HistoryStore;
  loadCategories: () => FileState<CategoriesConfig>;
  now: () => Date;
};

export type HistoryStats = ReturnType<typeof historyStats>;

export type AccountOutcome =
  | { accountDir: string; summary: Summary }
  | { accountDir: string; error: string }
  // Statements of an account the ledger does not have yet (a new account): left out this time.
  | { accountDir: string; skipped: string };

export type RefreshHistoryResult =
  | {
      ok: true;
      accounts: AccountOutcome[];
      history: { before: HistoryStats | null; after: HistoryStats };
    }
  // The upload or the config is wrong. Nothing was changed.
  | { ok: false; reason: 'invalid'; error: string }
  // Labelling or building the history failed. Nothing was changed either.
  | { ok: false; reason: 'not-updated'; error: string; accounts: AccountOutcome[] };

export const NOT_IN_LEDGER = 'No account in the ledger has this name yet.';

const backupName = (now: Date) =>
  `moneywiz-${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}Z.csv`;

type Labelled = { accountDir: string; csv: string; file: BankFile; summary: Summary };

function label(
  { accountDir, statements }: { accountDir: string; statements: StatementText[] },
  ledger: Ledger,
  ledgerDirs: Set<string>,
): AccountOutcome | Labelled {
  if (!ledgerDirs.has(accountDir)) return { accountDir, skipped: NOT_IN_LEDGER };
  const result = labelAccount(accountDir, ledger, statements);
  if (!result.ok) return { accountDir, error: result.error };
  const bank = accountDir.split('-')[0];
  // labelAccount accepted the directory, so its bank prefix is valid.
  if (!isBank(bank)) return { accountDir, error: 'Directory name must start with a bank.' };
  const file = { bank, rows: result.rows };
  return { accountDir, csv: result.csv, file, summary: result.summary };
}

const outcome = (l: AccountOutcome | Labelled): AccountOutcome =>
  'summary' in l ? { accountDir: l.accountDir, summary: l.summary } : l;

// Replace the ledger, label every account, rebuild history.json. Everything is worked out in
// memory first and written only when all of it succeeded, so a failed refresh changes nothing.
// It runs synchronously, so two refreshes (or a refresh and an upload saving statements) never
// interleave their writes.
export function refreshHistory(ledgerText: string, deps: RefreshHistoryDeps): RefreshHistoryResult {
  const categories = deps.loadCategories();
  if (categories.status !== 'loaded') {
    return {
      ok: false,
      reason: 'invalid',
      error: `categories.json is ${categories.status}: the history cannot be built.`,
    };
  }
  const statements = deps.statements.list();
  if (statements.length === 0) {
    return { ok: false, reason: 'invalid', error: 'No statements under raw/: nothing to label.' };
  }
  const accountDirs = statements.map((s) => s.accountDir);
  const check = validateLedger(ledgerText, deps.ledger.read(), accountDirs);
  if (!check.ok) return { ok: false, reason: 'invalid', error: check.error };

  const { ledger } = check;
  const ledgerDirs = new Set(
    [...ledger.rows, ...ledger.invalidRows].map((row) => accountSlug(row.account)),
  );
  const results = statements.map((s) => label(s, ledger, ledgerDirs));
  const accounts = results.map(outcome);
  const labelled = results.filter((r): r is Labelled => 'file' in r);

  const failed = accounts.filter((a) => 'error' in a).length;
  if (failed > 0) {
    return {
      ok: false,
      reason: 'not-updated',
      error: `Nothing changed: ${failed} account(s) could not be labelled.`,
      accounts,
    };
  }
  if (labelled.length === 0) {
    return {
      ok: false,
      reason: 'not-updated',
      error: 'Nothing changed: no account in raw/ is in the ledger.',
      accounts,
    };
  }
  const built = historyFromLabelled(
    labelled.map((l) => l.file),
    categories.value,
  );
  if (!built.ok) {
    return { ok: false, reason: 'not-updated', error: `Nothing changed: ${built.error}`, accounts };
  }

  const before = deps.history.readHistory();
  deps.ledger.replace(ledgerText, backupName(deps.now()));
  labelled.forEach((l) => deps.history.writeLabelled(l.accountDir, l.csv));
  deps.history.writeHistory(built.history);
  return {
    ok: true,
    accounts,
    history: {
      before: before ? historyStats(before) : null,
      after: historyStats(built.history),
    },
  };
}
