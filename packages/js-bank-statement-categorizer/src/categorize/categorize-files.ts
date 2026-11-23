import { Bank, mergeByDay, STATEMENT_PARSERS, Transaction } from 'js-bank-statement-core';
import { classifyBatch, Statement } from '../batch';
import type { Classifier } from '../classifiers';
import type { AccountsConfig } from '../config';
import type { FileState } from '../files';
import { formatMoneyWizCsv } from '../money-wiz';
import type { PipelineSources } from '../pipeline';
import { identifyStatement } from '../statements';
import { buildSummary, FileResult, Summary } from './summary';

// An uploaded statement: its text and the name the bank gave the file.
export type UploadedFile = { name: string; text: string };

export type CategorizeDeps = {
  sources: PipelineSources;
  classifierFor: (bank: Bank) => Classifier;
};

export type CategorizeResult =
  | { ok: true; csv: string; summary: Summary }
  | { ok: false; summary: Summary };

const NO_ACCOUNTS =
  'accounts.json is missing or invalid, so statements cannot be matched to accounts.';

type Read =
  | { ok: true; account: string; bank: Bank; transactions: Transaction[] }
  | { ok: false; error: string };

function readStatement(file: UploadedFile, accounts: FileState<AccountsConfig>): Read {
  if (accounts.status !== 'loaded') return { ok: false, error: NO_ACCOUNTS };
  const identified = identifyStatement(file.text, file.name, accounts.value.accounts);
  if (!identified.ok) return identified;
  const parsed = STATEMENT_PARSERS[identified.bank](file.text);
  if (!parsed.ok) return { ok: false, error: `${identified.account}: ${parsed.error}` };
  return { ...identified, transactions: parsed.transactions };
}

// One statement per account, in the order accounts first appear. Files of one account may
// overlap; they are merged by day as the labeller does, so overlapping days are written once.
function statementsByAccount(read: Read[], names: string[]): Statement[] {
  const files = read.flatMap((r, i) => (r.ok ? [{ ...r, name: names[i] }] : []));
  return [...new Set(files.map((file) => file.account))].map((account) => {
    const own = files.filter((file) => file.account === account);
    return { account, bank: own[0].bank, transactions: mergeByDay(own) };
  });
}

// Text that was not UTF-8 decodes with replacement characters.
const notUtf8 = (text: string) => text.includes('�');

// Every uploaded file to one MoneyWiz CSV: identify, parse, merge per account, classify the
// batch, decide transfers. A file that cannot be identified or parsed is left out and reported in
// the summary; with no file left there is no CSV.
export async function categorizeFiles(
  files: UploadedFile[],
  deps: CategorizeDeps,
): Promise<CategorizeResult> {
  const read = files.map((file) => readStatement(file, deps.sources.accounts));
  const results: FileResult[] = read.map((r, i) =>
    r.ok
      ? { account: r.account, rows: r.transactions.length, notUtf8: notUtf8(files[i].text) }
      : { error: r.error },
  );
  const statements = statementsByAccount(
    read,
    files.map((file) => file.name),
  );
  if (statements.length === 0) {
    return { ok: false, summary: buildSummary(results, [], [], []) };
  }

  const { decisions, warnings } = await classifyBatch(statements, deps.sources, deps.classifierFor);
  const csv = formatMoneyWizCsv(
    statements.map((statement, i) => ({
      account: statement.account,
      transactions: statement.transactions,
      decisions: decisions[i],
    })),
  );
  return { ok: true, csv, summary: buildSummary(results, statements, decisions, warnings) };
}
