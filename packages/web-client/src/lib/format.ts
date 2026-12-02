import type {
  AccountOutcome,
  FileOutcome,
  HistoryStats,
  Source,
  Status,
  Summary,
} from './api-types';

// What the pages show, worked out from the server's answers. No DOM, no clock.

const SOURCE_LABELS: [Source, string][] = [
  ['bank-rule', 'Interest and tax rules'],
  ['account-rule', 'Transfers (account rules)'],
  ['history', 'History'],
  ['llm', 'Ollama'],
  ['onnx', 'ONNX'],
  ['review', 'To review in MoneyWiz'],
];

export const sourceRows = (sources: Summary['sources']) =>
  SOURCE_LABELS.filter(([source]) => sources[source]).map(([source, label]) => ({
    label,
    count: sources[source] as number,
  }));

export const rowsWritten = (sources: Summary['sources']) =>
  Object.values(sources).reduce((total, n) => total + (n ?? 0), 0);

// Files are named by their position: statement names start with account numbers.
export const fileLine = (file: FileOutcome, index: number) =>
  'error' in file
    ? `File ${index + 1}: not processed. ${file.error}`
    : `File ${index + 1}: ${file.account}, ${file.rows} rows`;

export const leftOutRows = (leftOut: Summary['leftOut']) =>
  Object.entries(leftOut).map(([account, count]) => `${count} from ${account}`);

// The same name the categorize CLI gives its output.
export const csvFileName = (now: Date) =>
  `money-wiz-${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}Z.csv`;

export const accountLine = (outcome: AccountOutcome) => {
  if ('error' in outcome) return `${outcome.accountDir}: failed. ${outcome.error}`;
  if ('skipped' in outcome) return `${outcome.accountDir}: skipped. ${outcome.skipped}`;
  const s = outcome.summary;
  return (
    `${outcome.accountDir}: ${s.statementRows} rows, ${s.exact + s.near} matched ` +
    `(${s.near} within 3 days), ${s.unmatched} unmatched`
  );
};

const change = (before: number | undefined, after: number) =>
  before === undefined
    ? `${after}`
    : `${before} → ${after}${after === before ? '' : ` (${after > before ? '+' : ''}${after - before})`}`;

export const historyChanges = (before: HistoryStats | null, after: HistoryStats) => [
  { label: 'Accounts', value: change(before?.accounts, after.accounts) },
  { label: 'Merchants', value: change(before?.merchants, after.merchants) },
  { label: 'Rows', value: change(before?.rows, after.rows) },
];

// A drop or choice of files keeps the CSV files only; the others are counted, to say so.
export const csvFiles = (files: File[]) => {
  const csv = files.filter((f) => f.name.toLowerCase().endsWith('.csv'));
  return { csv, ignored: files.length - csv.length };
};

export const ignoredLine = (ignored: number) =>
  ignored === 0 ? '' : `${ignored} ${ignored === 1 ? 'file' : 'files'} ignored: not CSV.`;

export const chosenLabel = (count: number, noun: string, plural = `${noun}s`) =>
  count === 0 ? `No ${plural} chosen` : `${count} ${count === 1 ? noun : plural} chosen`;

// The Ollama badge: from the status's `ollama` field, never from the text of the status lines.
export function ollamaBadge(status: Status): { text: string; ok: boolean } {
  if (!status.ollama) return { text: 'Ollama off: ONNX only', ok: false };
  return status.ollama.reachable
    ? { text: `Ollama on: ${status.ollama.model}`, ok: true }
    : { text: `Ollama not answering: ONNX only`, ok: false };
}

export const transfersLine = (transfers: Summary['transfers']) =>
  `Transfers: ${transfers.outgoing} outgoing, ${transfers.paired} paired in this upload` +
  (transfers.incomingReview > 0 ? `, ${transfers.incomingReview} incoming to review.` : '.');
