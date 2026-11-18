import { SplitInfo } from './build-splits';
import { MerchantMetrics, TimeMetrics } from './metrics';

export type BankResult<M> =
  | { ok: true; accounts: Record<string, M>; rows: number; milliseconds: number }
  | { ok: false; error: string };

// data/eval/report.json. Counts, account and category names only: no payees or amounts.
export type EvalReport = {
  info: SplitInfo;
  time: Record<string, BankResult<TimeMetrics>>;
  merchant: Record<string, BankResult<MerchantMetrics>>;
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

function bankLines<M>(
  banks: Record<string, BankResult<M>>,
  header: string[],
  cells: (metrics: M) => string[],
): string[] {
  return Object.entries(banks).flatMap(([bank, result]) => {
    if (!result.ok) return [`${bank}: failed: ${result.error}`];
    const perRow = result.rows === 0 ? 0 : result.milliseconds / result.rows;
    return [
      `${bank}: ${result.rows} test rows in ${Math.round(result.milliseconds)} ms (${perRow.toFixed(1)} ms/row)`,
      ...table([
        header,
        ...Object.entries(result.accounts).map(([account, m]) => [account, ...cells(m)]),
      ]).map((line) => `  ${line}`),
    ];
  });
}

const sources = (m: TimeMetrics) =>
  Object.entries(m.sources)
    .map(([source, n]) => `${source} ${n}`)
    .join(', ');

export function formatReport(report: EvalReport): string {
  const { info } = report;
  return [
    `Time split: test rows after ${info.cutoff}`,
    ...bankLines(
      report.time,
      [
        'account',
        'rows',
        'overall',
        'spending',
        'transfers ok',
        'as spending',
        'wrongly transfer',
        'review',
        'sources',
      ],
      (m) => [
        String(m.rows),
        pct(m.correct, m.rows),
        pct(m.spendingCorrect, m.spendingRows),
        `${m.transfersRecognised}/${m.transferRows}`,
        String(m.transfersAsSpending),
        String(m.spendingAsTransfer),
        String(m.review),
        sources(m),
      ],
    ),
    '',
    `Merchant split: ${info.testMerchants} of ${info.merchants} merchants in the test set (seed ${info.seed})`,
    ...bankLines(report.merchant, ['account', 'rows', 'accuracy', 'review'], (m) => [
      String(m.rows),
      pct(m.correct, m.answered),
      pct(m.review, m.rows),
    ]),
  ].join('\n');
}
