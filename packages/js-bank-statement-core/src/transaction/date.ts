// Transaction dates are calendar dates (YYYY/MM/DD) with no time zone; compare them in UTC
// so the host's zone and daylight saving never shift a day.
const toUtcDays = (date: string): number => {
  const [year, month, day] = date.split('/').map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
};

export function daysBetween(from: string, to: string): number {
  return toUtcDays(to) - toUtcDays(from);
}
