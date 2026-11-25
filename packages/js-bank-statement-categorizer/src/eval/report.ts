import { Thresholds } from '../pipeline';
import { BankRuleCounts } from './bank-rule-counts';
import { SplitInfo } from './build-splits';
import { MerchantMetrics, TimeMetrics } from './metrics';
import { SweepRow } from './sweep';
import { TransferMetrics } from './transfer-metrics';

export type BankResult<M> =
  | {
      ok: true;
      accounts: Record<string, M>;
      rows: number;
      milliseconds: number; // the classifier over all test rows (ONNX), or the whole run (Ollama)
      requests?: number; // Ollama: one per account and merchant key
      warnings: string[];
    }
  | { ok: false; error: string };

// data/eval/report.json. Counts, account and category names only: no payees or amounts.
export type EvalReport = {
  info: SplitInfo;
  thresholds: Thresholds;
  time: Record<string, BankResult<TimeMetrics>>;
  merchant: Record<string, BankResult<MerchantMetrics>>;
  // History thresholds on the time split; ONNX thresholds on the merchant split.
  sweep: { history: Record<string, SweepRow[]>; onnx: Record<string, SweepRow[]> };
  // All banks' time-split test rows as one upload batch.
  transfers?: TransferMetrics;
  // Interest and withholding tax rule over every labelled-file row, or why they were not read.
  bankRule?: BankRuleCounts | { error: string };
  // When OLLAMA_URL and OLLAMA_MODEL are set: on the merchant split Ollama alone and as ONNX's
  // second opinion; on the time split the whole pipeline with the second opinion.
  ollama?: {
    model: string;
    merchant: Record<string, BankResult<MerchantMetrics>>;
    combined: Record<string, BankResult<MerchantMetrics>>;
    time: Record<string, BankResult<TimeMetrics>>;
  };
};

const pct = (n: number, d: number) => (d === 0 ? '-' : `${((100 * n) / d).toFixed(1)}%`);

const table = (rows: string[][]) => {
  const widths = rows[0].map((_, c) => Math.max(...rows.map((row) => row[c].length)));
  return rows.map((row) =>
    row
      .map((cell, c) => cell.padEnd(widths[c]))
      .join('  ')
      .trimEnd(),
  );
};

const indent = (lines: string[]) => lines.map((line) => `  ${line}`);

const timing = (label: string, result: Extract<BankResult<unknown>, { ok: true }>) => {
  const [per, unit] =
    result.requests !== undefined ? [result.requests, 'merchant'] : [result.rows, 'row'];
  const each = per === 0 ? 0 : result.milliseconds / per;
  const count = result.requests !== undefined ? `, ${result.requests} merchants` : '';
  return `${label} ${Math.round(result.milliseconds)} ms${count} (${each.toFixed(1)} ms/${unit})`;
};

function bankLines<M>(
  banks: Record<string, BankResult<M>>,
  header: string[],
  cells: (metrics: M) => string[],
  details: (metrics: M) => string[] = () => [],
  label = 'ONNX',
): string[] {
  return Object.entries(banks).flatMap(([bank, result]) => {
    if (!result.ok) return [`${bank}: failed: ${result.error}`];
    const accounts = Object.entries(result.accounts);
    return [
      `${bank}: ${result.rows} test rows, ${timing(label, result)}`,
      ...result.warnings.map((warning) => `  warning: ${warning}`),
      ...indent(table([header, ...accounts.map(([account, m]) => [account, ...cells(m)])])),
      ...accounts.flatMap(([account, m]) => details(m).map((line) => `  ${account}: ${line}`)),
    ];
  });
}

const listCounts = (counts: Partial<Record<string, number>>) =>
  Object.entries(counts)
    .map(([key, n]) => `${key} ${n}`)
    .join(', ');

const sourceLine = (m: TimeMetrics) =>
  Object.entries(m.sources)
    .map(([source, t]) =>
      source === 'review'
        ? `review ${t!.rows}`
        : `${source} ${t!.rows} (${pct(t!.correct, t!.rows)})`,
    )
    .join(', ');

const timeDetails = (m: TimeMetrics) => [
  `sources: ${sourceLine(m)}`,
  ...(m.review > 0 ? [`review: ${listCounts(m.reviewReasons)}`] : []),
  ...(m.historySingleRow.rows > 0
    ? [
        `history from a single row: ${m.historySingleRow.rows} (${pct(m.historySingleRow.correct, m.historySingleRow.rows)})`,
      ]
    : []),
];

function sweepLines(title: string, banks: Record<string, SweepRow[]>, current: number): string[] {
  return [
    title,
    ...Object.entries(banks).flatMap(([bank, rows]) =>
      rows.length === 0
        ? []
        : [
            `${bank}:`,
            ...indent(
              table([
                ['threshold', 'answered', 'accuracy', 'review', 'transfer errors'],
                ...rows.map((r) => [
                  `${r.threshold}${r.threshold === current ? ' *' : ''}`,
                  `${r.answered}/${r.rows} (${pct(r.answered, r.rows)})`,
                  pct(r.correct, r.answered),
                  String(r.review),
                  String(r.transferErrors),
                ]),
              ]),
            ),
          ],
    ),
  ];
}

function transferLines(m: TransferMetrics | undefined): string[] {
  if (!m) return [];
  return [
    '',
    'Transfers between uploaded accounts (time split, every evaluated bank as one batch):',
    `  outgoing: ${m.outgoingRight}/${m.outgoing} output as a transfer to the right account (${pct(m.outgoingRight, m.outgoing)}), ${m.paired} paired in the batch`,
    `  incoming: ${m.incoming}; ${m.incomingReview} output as review, ${m.incomingOutput} output as a category or transfer (would be booked twice)`,
    `  left out: ${m.leftOut}, of which ${m.leftOutTransfers} are transfers in the ledger (${m.leftOut - m.leftOutTransfers} lost income)`,
  ];
}

function bankRuleLines(counts: EvalReport['bankRule']): string[] {
  if (!counts) return [];
  if ('error' in counts) return ['', `Interest and tax rule: not counted: ${counts.error}`];
  return [
    '',
    `Interest and tax rule (all labelled rows): ${counts.hits} hits; ${listCounts(counts.byLabel)}`,
  ];
}

const TIME_HEADER = [
  'account',
  'rows',
  'overall',
  'spending',
  'transfers ok',
  'wrong account',
  'as spending',
  'wrongly transfer',
  'review',
];

const timeCells = (m: TimeMetrics) => [
  String(m.rows),
  pct(m.correct, m.rows),
  pct(m.spendingCorrect, m.spendingRows),
  `${m.transfersRecognised}/${m.transferRows}`,
  String(m.transfersWrongAccount),
  `${m.transfersAsSpending} (${m.transfersAsSpendingTransferOnly} transfer-only type)`,
  String(m.spendingAsTransfer),
  String(m.review),
];

const MERCHANT_HEADER = [
  'account',
  'rows',
  'right',
  'wrong',
  'accuracy',
  'review',
  'suggestion ok',
];

const merchantCells = (m: MerchantMetrics) => [
  String(m.rows),
  String(m.correct),
  String(m.answered - m.correct),
  pct(m.correct, m.answered),
  `${m.review} (${pct(m.review, m.rows)})`,
  `${m.suggestionCorrect}/${m.review}`,
];

function ollamaLines(ollama: EvalReport['ollama']): string[] {
  if (!ollama) return ['', 'Ollama: not evaluated (set OLLAMA_URL and OLLAMA_MODEL).'];
  return [
    '',
    `Ollama ${ollama.model} alone, merchant split (rows without an answer count as review):`,
    ...bankLines(ollama.merchant, MERCHANT_HEADER, merchantCells, () => [], 'Ollama'),
    '',
    `ONNX and Ollama combined, merchant split:`,
    ...bankLines(ollama.combined, MERCHANT_HEADER, merchantCells, () => [], 'Ollama'),
    '',
    `ONNX and Ollama combined, time split (whole pipeline; review counts as wrong):`,
    ...bankLines(ollama.time, TIME_HEADER, timeCells, timeDetails, 'run'),
  ];
}

export function formatReport(report: EvalReport): string {
  const { info, thresholds } = report;
  return [
    `Thresholds: history ${thresholds.history}, onnx ${thresholds.onnx}`,
    '',
    `Time split: test rows after ${info.cutoff} (review counts as wrong)`,
    ...bankLines(report.time, TIME_HEADER, timeCells, timeDetails),
    '',
    `Merchant split: ${info.testMerchants} of ${info.merchants} merchants in the test set (seed ${info.seed})`,
    ...bankLines(report.merchant, MERCHANT_HEADER, merchantCells),
    ...ollamaLines(report.ollama),
    '',
    ...sweepLines(
      'History threshold (time split; answered = rows decided by history):',
      report.sweep.history,
      thresholds.history,
    ),
    '',
    ...sweepLines(
      'ONNX threshold (merchant split; answered = rows not sent to review):',
      report.sweep.onnx,
      thresholds.onnx,
    ),
    ...transferLines(report.transfers),
    ...bankRuleLines(report.bankRule),
  ].join('\n');
}
