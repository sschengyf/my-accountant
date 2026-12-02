export const TEST_MONTHS = 2;

export type Split<T> = { train: T[]; test: T[] };

// `date` is YYYY/MM/DD. The day is clamped to the end of the earlier month (05/31 → 03/31,
// 04/30 → 02/28). String and UTC arithmetic only, so the host time zone never matters.
export function monthsBefore(date: string, months: number): string {
  const [year, month, day] = date.split('/').map(Number);
  const index = year * 12 + (month - 1) - months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${y}/${pad(m)}/${pad(Math.min(day, lastDay))}`;
}

// The latest date in the data minus TEST_MONTHS; empty when there are no samples.
export function timeCutoff(samples: { Date: string }[]): string {
  if (samples.length === 0) return '';
  const latest = samples.map((sample) => sample.Date).reduce((a, b) => (a > b ? a : b));
  return monthsBefore(latest, TEST_MONTHS);
}

// The test set is everything after the cutoff.
export function splitAtCutoff<T extends { Date: string }>(samples: T[], cutoff: string): Split<T> {
  return {
    train: samples.filter((sample) => sample.Date <= cutoff),
    test: samples.filter((sample) => sample.Date > cutoff),
  };
}
