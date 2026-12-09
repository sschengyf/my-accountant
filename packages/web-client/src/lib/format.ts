import type { StatusResult } from './api';
import type {
  AccountOutcome,
  FileOutcome,
  HistoryStats,
  Source,
  Status,
  Summary,
} from './api-types';

// What the pages show, worked out from the server's answers. No DOM, no clock.

// How a badge, a card or a row is coloured; `muted` is a deliberate off state.
export type Tone = 'ok' | 'warn' | 'problem' | 'muted';
export type Badge = { text: string; tone: Tone };
export type Card = { label: string; value: string; note?: string; tone?: Tone };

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

const plural = (count: number, noun: string, nouns = `${noun}s`) =>
  `${count} ${count === 1 ? noun : nouns}`;

// The numbers at the top of a categorize result.
export function summaryCards(summary: Summary): Card[] {
  const review = summary.sources.review ?? 0;
  const failed = summary.files.filter((file) => 'error' in file).length;
  const { outgoing, paired } = summary.transfers;
  return [
    { label: 'Rows in the CSV', value: `${rowsWritten(summary.sources)}` },
    { label: 'To review', value: `${review}`, tone: review > 0 ? 'warn' : 'ok' },
    { label: 'Transfers', value: `${outgoing}`, note: `${paired} paired` },
    {
      label: 'Files',
      value: `${summary.files.length - failed} of ${summary.files.length}`,
      note: failed > 0 ? `${failed} not processed` : undefined,
      tone: failed > 0 ? 'problem' : undefined,
    },
  ];
}

// Files are named by their position: statement names start with account numbers.
export const fileRows = (files: FileOutcome[]) =>
  files.map((file, i) =>
    'error' in file
      ? { position: i + 1, error: file.error }
      : { position: i + 1, account: file.account, rows: file.rows },
  );

export const leftOutRows = (leftOut: Summary['leftOut']) =>
  Object.entries(leftOut).map(([account, count]) => `${count} from ${account}`);

export const transfersLine = (transfers: Summary['transfers']) =>
  `${plural(transfers.outgoing, 'outgoing transfer')}, ${transfers.paired} paired in this upload` +
  (transfers.incomingReview > 0 ? `, ${transfers.incomingReview} incoming to review.` : '.');

export const savedLine = (saved: number) =>
  saved === 0
    ? 'No new statements kept for the history.'
    : `${plural(saved, 'new statement')} kept for the next history update.`;

// The same name the categorize CLI gives its output.
export const csvFileName = (now: Date) =>
  `money-wiz-${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}Z.csv`;

// One table row per account of a history update.
export const accountRows = (accounts: AccountOutcome[]) =>
  accounts.map((outcome) => {
    if ('error' in outcome)
      return { account: outcome.accountDir, note: outcome.error, tone: 'problem' as Tone };
    if ('skipped' in outcome)
      return { account: outcome.accountDir, note: outcome.skipped, tone: 'muted' as Tone };
    const s = outcome.summary;
    return {
      account: outcome.accountDir,
      rows: s.statementRows,
      matched: s.exact + s.near,
      near: s.near,
      unmatched: s.unmatched,
      tone: (s.unmatched > 0 ? 'warn' : 'ok') as Tone,
    };
  });

const change = (before: number | undefined, after: number) => {
  if (before === undefined) return 'first build';
  if (before === after) return 'no change';
  return `${after > before ? '+' : ''}${after - before} (was ${before})`;
};

// The history after an update, each number with how it changed.
export const historyCards = (before: HistoryStats | null, after: HistoryStats): Card[] => [
  { label: 'Accounts', value: `${after.accounts}`, note: change(before?.accounts, after.accounts) },
  {
    label: 'Merchants',
    value: `${after.merchants}`,
    note: change(before?.merchants, after.merchants),
  },
  { label: 'Rows', value: `${after.rows}`, note: change(before?.rows, after.rows) },
];

// A drop or choice of files keeps the CSV files only; the others are counted, to say so.
export const csvFiles = (files: File[]) => {
  const csv = files.filter((f) => f.name.toLowerCase().endsWith('.csv'));
  return { csv, ignored: files.length - csv.length };
};

export const ignoredLine = (ignored: number) =>
  ignored === 0 ? '' : `${plural(ignored, 'file')} ignored: not CSV.`;

// What the drop area says is chosen; empty when nothing is.
export const chosenLabel = (count: number, noun: string, nouns = `${noun}s`) =>
  count === 0 ? '' : `${plural(count, noun, nouns)} chosen`;

// The Ollama badge: from the status's `ollama` field, never from the text of the status lines.
export function ollamaBadge(status: Status): Badge {
  if (!status.ollama) return { text: 'Ollama off', tone: 'muted' };
  return status.ollama.reachable
    ? { text: `Ollama ${status.ollama.model}`, tone: 'ok' }
    : { text: 'Ollama not answering, ONNX only', tone: 'warn' };
}

// Config and data files, from their states: a problem means a layer is skipped.
export function filesBadge(status: Status): Badge {
  if (status.files.length === 0) return { text: 'Config state unknown', tone: 'muted' };
  const problems = status.files.filter((file) => file.state !== 'loaded');
  if (problems.length === 0) return { text: 'Config and history loaded', tone: 'ok' };
  return {
    text: problems.map((file) => `${file.name} ${file.state}`).join(', '),
    tone: 'problem',
  };
}

// The status bar: the server, then Ollama and the files when the server answered.
export const statusBadges = (result: StatusResult): Badge[] =>
  result.ok
    ? [{ text: 'Server', tone: 'ok' }, ollamaBadge(result.status), filesBadge(result.status)]
    : [{ text: result.error, tone: 'problem' }];

// Whether uploads go to Ollama too, which makes them slow; unknown counts as no.
export const ollamaAnswers = (result: StatusResult | null) =>
  result?.ok === true && result.status.ollama?.reachable === true;

// The hint next to a running request.
export const busyHint = (ms: number, ollama: boolean) =>
  elapsed(ms) + (ollama ? ' · with Ollama this can take up to about 3 minutes' : '');

// How long a request has been running, as m:ss.
export const elapsed = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${`${seconds % 60}`.padStart(2, '0')}`;
};
