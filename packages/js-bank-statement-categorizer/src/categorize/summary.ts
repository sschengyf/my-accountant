import { amountToCents, Transaction } from 'js-bank-statement-core';
import type { Classification, Source } from '../pipeline';
import type { TransferDecision } from '../transfers';

// The processing summary (design decision 14): counts, account names and fixed texts only,
// never payees, amounts or file names (file names can hold account numbers).
export type Summary = {
  files: ({ account: string; rows: number } | { error: string })[];
  sources: Partial<Record<Source, number>>; // rows written to the CSV, by source
  transfers: { outgoing: number; paired: number; incomingReview: number };
  leftOut: Record<string, number>; // incoming transfers not written, by the account they came from
  warnings: string[];
  hints: string[];
  truncated?: true;
};

// What became of one uploaded file. `notUtf8`: its text had characters that could not be read.
export type FileResult = { account: string; rows: number; notUtf8: boolean } | { error: string };

// A processed account: its statements merged by day.
export type SummaryStatement = {
  account: string;
  transactions: Pick<Transaction, 'Date' | 'Amount'>[];
};

export const ONE_OF_UPLOADED = 'one of the uploaded accounts';

export const IMPORT_HINTS = [
  'Import with the date format YYYY-MM-DD.',
  'Where dates overlap with earlier imports, MoneyWiz lists duplicates: the default Clear & Reconcile is fine.',
];
const LEFT_OUT_HINT =
  "Incoming transfers left out: make sure the other account's outgoing transfer is or will be imported.";
const LOW_DAYS_WARNING =
  'Every date has a day of 12 or less: check the date format (YYYY-MM-DD) when importing.';

// A review row that may be a transfer: candidates named, or a Tran Type only transfers use.
const isPossibleTransfer = (classification: Classification) =>
  classification.kind === 'review' &&
  (classification.suggestion?.kind === 'transfer' || classification.reason === 'possible-transfer');

const countBy = (keys: string[]): Record<string, number> =>
  Object.fromEntries([...new Set(keys)].sort().map((k) => [k, keys.filter((x) => x === k).length]));

// Warnings about the files themselves: text that was not UTF-8, and overlapping files of one
// account whose shared days were written once. Files are numbered from 1 in upload order.
function fileWarnings(files: FileResult[], statements: SummaryStatement[]): string[] {
  const notUtf8 = files.flatMap((file, i) =>
    'account' in file && file.notUtf8
      ? [`File ${i + 1} (${file.account}): not UTF-8, some characters were replaced.`]
      : [],
  );
  const overlaps = statements.flatMap((statement) => {
    const uploaded = files
      .filter((file) => 'account' in file && file.account === statement.account)
      .reduce((sum, file) => sum + ('rows' in file ? file.rows : 0), 0);
    const once = uploaded - statement.transactions.length;
    return once > 0
      ? [`${statement.account}: ${once} rows of overlapping files were written once.`]
      : [];
  });
  return [...notUtf8, ...overlaps];
}

// `decisions` holds one list per processed statement, in the order of `statements`.
export function buildSummary(
  files: FileResult[],
  statements: SummaryStatement[],
  decisions: TransferDecision[][],
  warnings: string[],
): Summary {
  const rows = statements.flatMap((statement, s) =>
    statement.transactions.map((transaction, i) => ({
      cents: amountToCents(transaction.Amount) ?? 0,
      day: Number(transaction.Date.split('/')[2]),
      decision: decisions[s][i],
    })),
  );
  const written = rows.flatMap((row) =>
    row.decision.output ? [{ ...row, classification: row.decision.classification }] : [],
  );
  const leftOut = rows.flatMap((row) => (row.decision.output ? [] : [row.decision.from]));
  // About the dates MoneyWiz reads, so only the rows written to the CSV count.
  const lowDays = written.length > 0 && written.every((row) => row.day <= 12);
  return {
    files: files.map((file) =>
      'account' in file ? { account: file.account, rows: file.rows } : { error: file.error },
    ),
    sources: countBy(written.map((row) => row.classification.source)),
    transfers: {
      outgoing: written.filter((r) => r.classification.kind === 'transfer' && r.cents < 0).length,
      paired: written.filter((r) => r.decision.paired).length,
      incomingReview: written.filter((r) => isPossibleTransfer(r.classification) && r.cents > 0)
        .length,
    },
    leftOut: countBy(leftOut.map((from) => (from.length === 1 ? from[0] : ONE_OF_UPLOADED))),
    warnings: [
      ...warnings,
      ...fileWarnings(files, statements),
      ...(lowDays ? [LOW_DAYS_WARNING] : []),
    ],
    hints: [...IMPORT_HINTS, ...(leftOut.length > 0 ? [LEFT_OUT_HINT] : [])],
  };
}

export const MAX_SUMMARY_BYTES = 4096;

// JSON for the X-Categorize-Summary header: ASCII only, at most MAX_SUMMARY_BYTES. Too long, it
// drops the hints, then the per-file details, then everything but the counts of files (the
// response body of a failed upload and the CLI still have the whole summary).
export function encodeSummary(summary: Summary): string {
  const encode = (value: object) =>
    JSON.stringify(value).replace(
      /[^\x20-\x7e]/g,
      (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
    );
  const failed = summary.files.filter((file) => 'error' in file).length;
  const fileCounts = { processed: summary.files.length - failed, failed };
  const attempts: object[] = [
    summary,
    { ...summary, hints: [], truncated: true },
    { ...summary, hints: [], files: fileCounts, truncated: true },
    { files: fileCounts, truncated: true },
  ];
  return attempts.map(encode).find((json) => json.length <= MAX_SUMMARY_BYTES)!;
}
