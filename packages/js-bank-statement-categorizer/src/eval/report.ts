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
      milliseconds: number; // ONNX inference over all test rows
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

function bankLines<M>(
  banks: Record<string, BankResult<M>>,
  header: string[],
  cells: (metrics: M) => string[],
  details: (metrics: M) => string[] = () => [],
): string[] {
  return Object.entries(banks).flatMap(([bank, result]) => {
    if (!result.ok) return [`${bank}: failed: ${result.error}`];
    const perRow = result.rows === 0 ? 0 : result.milliseconds / result.rows;
    const accounts = Object.entries(result.accounts);
    return [
      `${bank}: ${result.rows} test rows, ONNX ${Math.round(result.milliseconds)} ms (${perRow.toFixed(1)} ms/row)`,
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

export function formatReport(report: EvalReport): string {
  const { info, thresholds } = report;
  return [
    `Thresholds: history ${thresholds.history}, onnx ${thresholds.onnx}`,
    '',
    `Time split: test rows after ${info.cutoff} (review counts as wrong)`,
    ...bankLines(
      report.time,
      [
        'account',
        'rows',
        'overall',
        'spending',
        'transfers ok',
        'wrong account',
        'as spending',
        'wrongly transfer',
        'review',
      ],
      (m) => [
        String(m.rows),
        pct(m.correct, m.rows),
        pct(m.spendingCorrect, m.spendingRows),
        `${m.transfersRecognised}/${m.transferRows}`,
        String(m.transfersWrongAccount),
        `${m.transfersAsSpending} (${m.transfersAsSpendingTransferOnly} transfer-only type)`,
        String(m.spendingAsTransfer),
        String(m.review),
      ],
      timeDetails,
    ),
    '',
    `Merchant split: ${info.testMerchants} of ${info.merchants} merchants in the test set (seed ${info.seed})`,
    ...bankLines(report.merchant, ['account', 'rows', 'accuracy', 'review'], (m) => [
      String(m.rows),
      pct(m.correct, m.answered),
      pct(m.review, m.rows),
    ]),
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
