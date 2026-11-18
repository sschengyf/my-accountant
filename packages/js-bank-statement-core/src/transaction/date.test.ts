import { daysBetween } from './date';

describe('daysBetween', () => {
  it.each([
    ['2026/04/09', '2026/04/09', 0],
    ['2026/04/09', '2026/04/12', 3],
    ['2026/04/12', '2026/04/09', -3],
    ['2026/02/27', '2026/03/02', 3],
    ['2024/02/28', '2024/03/01', 2],
    ['2025/12/31', '2026/01/01', 1],
    // New Zealand daylight saving starts 2026/09/27 and ends 2026/04/05.
    ['2026/09/26', '2026/09/28', 2],
    ['2026/04/04', '2026/04/06', 2],
  ])('from %s to %s is %d days', (from, to, days) => {
    expect(daysBetween(from, to)).toBe(days);
  });
});
