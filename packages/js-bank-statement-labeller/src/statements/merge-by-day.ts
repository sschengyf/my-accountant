import { Transaction } from 'js-bank-statement-core';

export type StatementFile = { name: string; transactions: Transaction[] };

type Span = { file: StatementFile; first: string; last: string };

// Same order on every host, unlike localeCompare.
export const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const spanOf = (file: StatementFile): Span => {
  const dates = file.transactions.map((tx) => tx.Date).sort();
  return { file, first: dates[0], last: dates[dates.length - 1] };
};

const rowsOn = (file: StatementFile, date: string) =>
  file.transactions.filter((tx) => tx.Date === date);

// Picks the file that speaks for a day: it covers the day, its last date is the latest,
// then it has the most rows that day, then its name sorts first.
const ownerOf = (spans: Span[], date: string): StatementFile =>
  spans
    .filter((span) => span.first <= date && date <= span.last)
    .sort(
      (a, b) =>
        byCodeUnit(b.last, a.last) ||
        rowsOn(b.file, date).length - rowsOn(a.file, date).length ||
        byCodeUnit(a.file.name, b.file.name),
    )[0].file;

// Statements of one account may overlap. Banks export whole days, so for each day all rows
// come from a single file; rows are never de-duplicated one by one, which keeps legitimate
// identical transactions on the same day.
export function mergeByDay(files: StatementFile[]): Transaction[] {
  const spans = files.filter((file) => file.transactions.length > 0).map(spanOf);
  const dates = [...new Set(spans.flatMap((span) => span.file.transactions.map((tx) => tx.Date)))];
  return dates.sort().flatMap((date) => rowsOn(ownerOf(spans, date), date));
}
