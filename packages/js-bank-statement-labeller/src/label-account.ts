import { isBank, mergeByDay, STATEMENT_PARSERS } from 'js-bank-statement-core';
import { accountSlug, InvalidLedgerRow, isUnlabelled, LedgerRow } from './ledger';
import { matchLedger } from './matching';
import { labelledCsv, summarize, Summary, writeFileAtomic } from './output';
import { labelledPath, statementDir } from './paths';
import { readStatements } from './statements';

export type AccountResult = { ok: true; summary: Summary } | { ok: false; error: string };

// Labels one account directory (raw/<bank>-<account slug>/) and writes labelled/<dir>.csv.
// The bank prefix picks the parser; the MoneyWiz account is the one whose slug is the dir name.
export function labelAccount(
  accountDir: string,
  ledger: { rows: LedgerRow[]; invalidRows: InvalidLedgerRow[] },
  dataDir: string,
): AccountResult {
  const bank = accountDir.split('-')[0];
  if (!isBank(bank)) {
    return { ok: false, error: 'Directory name must start with asb-, anz- or kiwibank-.' };
  }

  const accounts = [...new Set([...ledger.rows, ...ledger.invalidRows].map((row) => row.account))];
  const matching = accounts.filter((name) => accountSlug(name) === accountDir);
  if (matching.length === 0) {
    return { ok: false, error: 'No MoneyWiz account in raw/moneywiz.csv matches this directory.' };
  }
  if (matching.length > 1) {
    return { ok: false, error: 'More than one MoneyWiz account matches this directory.' };
  }
  const [account] = matching;
  const invalid = ledger.invalidRows.find((row) => row.account === account);
  if (invalid) return { ok: false, error: invalid.error };

  const statements = readStatements(statementDir(dataDir, accountDir), STATEMENT_PARSERS[bank]);
  if (!statements.ok) return statements;

  const transactions = mergeByDay(statements.files);
  const accountRows = ledger.rows.filter((row) => row.account === account);
  const accountLedger = accountRows.filter((row) => !isUnlabelled(row));
  const result = matchLedger(transactions, accountLedger);

  writeFileAtomic(
    labelledPath(dataDir, accountDir),
    labelledCsv(transactions, result.matches, account),
  );
  return {
    ok: true,
    summary: summarize(transactions, result, {
      statementFiles: statements.files.length,
      ledgerRows: accountLedger.length,
      unlabelledLedgerRows: accountRows.length - accountLedger.length,
    }),
  };
}
