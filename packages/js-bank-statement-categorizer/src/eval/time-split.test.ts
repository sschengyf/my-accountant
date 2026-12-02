import { labelledRow } from '../../test/fixtures/labelled-row';
import { monthsBefore, splitAtCutoff, timeCutoff } from './time-split';

describe('monthsBefore', () => {
  it('goes back whole calendar months, across a year', () => {
    expect(monthsBefore('2026/11/06', 2)).toBe('2026/09/06');
    expect(monthsBefore('2026/01/15', 2)).toBe('2025/11/15');
  });

  it('clamps the day to the end of the earlier month', () => {
    expect(monthsBefore('2026/05/31', 2)).toBe('2026/03/31');
    expect(monthsBefore('2026/04/30', 2)).toBe('2026/02/28');
    expect(monthsBefore('2028/04/30', 2)).toBe('2028/02/29');
  });
});

describe('time split', () => {
  const rows = ['2026/09/06', '2026/09/07', '2026/11/06', '2026/01/01'].map((Date) =>
    labelledRow({ Date }),
  );

  it('cuts 2 months before the latest date and tests on the rows after it', () => {
    const cutoff = timeCutoff(rows);
    expect(cutoff).toBe('2026/09/06');
    const { train, test } = splitAtCutoff(rows, cutoff);
    expect(train.map((row) => row.Date)).toEqual(['2026/09/06', '2026/01/01']);
    expect(test.map((row) => row.Date)).toEqual(['2026/09/07', '2026/11/06']);
  });

  it('has no cutoff without samples', () => {
    expect(timeCutoff([])).toBe('');
  });
});
