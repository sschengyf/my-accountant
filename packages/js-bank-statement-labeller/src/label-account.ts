import {
  accountSlug,
  formatLabelled,
  isBank,
  LabelledRow,
  mergeByDay,
  STATEMENT_PARSERS,
} from 'js-bank-statement-core';
import { InvalidLedgerRow, isUnlabelled, LedgerRow } from './ledger';
import { matchLedger } from './matching';
import { labelledRows, summarize, Summary } from './output';
import { parseStatements, StatementText } from './statements';

export type AccountResult =
  | { ok: true; rows: LabelledRow[]; csv: string; summary: Summary }
  | { ok: false; error: string };

// Labels one account directory (raw/<bank>-<account slug>/): its statements are merged by day
// and matched with the account's ledger rows, giving the labelled rows and their CSV. No I/O: the
// caller reads the statements and writes labelled/<dir>.csv.
// The bank prefix picks the parser; the MoneyWiz account is the one whose slug is the dir name.
export function labelAccount(
  accountDir: string,
  ledger: { rows: LedgerRow[]; invalidRows: InvalidLedgerRow[] },
  statementTexts: StatementText[],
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

  const statements = parseStatements(statementTexts, STATEMENT_PARSERS[bank]);
  if (!statements.ok) return statements;

  const transactions = mergeByDay(statements.files);
  const accountRows = ledger.rows.filter((row) => row.account === account);
  const accountLedger = accountRows.filter((row) => !isUnlabelled(row));
  const result = matchLedger(transactions, accountLedger);

  const rows = labelledRows(transactions, result.matches, account);
  return {
    ok: true,
    rows,
    csv: formatLabelled(rows),
    summary: summarize(transactions, result, {
      statementFiles: statements.files.length,
      ledgerRows: accountLedger.length,
      unlabelledLedgerRows: accountRows.length - accountLedger.length,
    }),
  };
}
