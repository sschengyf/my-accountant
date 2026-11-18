import { Transaction } from 'js-bank-statement-core';
import { mergeByDay } from './merge-by-day';

const tx = (Date: string, Payee: string, Amount = '-1.00'): Transaction => ({
  Date,
  'Tran Type': 'EFTPOS',
  Payee,
  Memo: '',
  Amount,
});

const payees = (transactions: Transaction[]) => transactions.map((t) => `${t.Date} ${t.Payee}`);

describe('mergeByDay', () => {
  it('returns a single file sorted by date, keeping identical rows', () => {
    const file = {
      name: 'a.csv',
      transactions: [tx('2026/11/02', 'B'), tx('2026/11/01', 'A'), tx('2026/11/01', 'A')],
    };
    expect(payees(mergeByDay([file]))).toEqual(['2026/11/01 A', '2026/11/01 A', '2026/11/02 B']);
  });

  it('joins files that do not overlap', () => {
    const october = { name: 'oct.csv', transactions: [tx('2026/10/31', 'A')] };
    const november = { name: 'nov.csv', transactions: [tx('2026/11/01', 'B')] };
    expect(payees(mergeByDay([november, october]))).toEqual(['2026/10/31 A', '2026/11/01 B']);
  });

  it('takes each overlapping day from the file whose last date is latest', () => {
    const early = {
      name: 'early.csv',
      transactions: [tx('2026/11/01', 'A'), tx('2026/11/10', 'partial')],
    };
    const late = {
      name: 'late.csv',
      transactions: [
        tx('2026/11/10', 'complete'),
        tx('2026/11/10', 'complete'),
        tx('2026/11/15', 'C'),
      ],
    };
    expect(payees(mergeByDay([early, late]))).toEqual([
      '2026/11/01 A',
      '2026/11/10 complete',
      '2026/11/10 complete',
      '2026/11/15 C',
    ]);
  });

  it('keeps legitimate identical transactions on an overlapping day', () => {
    const first = {
      name: 'a.csv',
      transactions: [tx('2026/11/05', 'Coffee'), tx('2026/11/06', 'X')],
    };
    const second = {
      name: 'b.csv',
      transactions: [tx('2026/11/05', 'Coffee'), tx('2026/11/05', 'Coffee'), tx('2026/11/07', 'Y')],
    };
    expect(payees(mergeByDay([first, second])).filter((p) => p.includes('Coffee'))).toHaveLength(2);
  });

  it('drops days a later file covers without rows', () => {
    const first = {
      name: 'a.csv',
      transactions: [tx('2026/11/01', 'A'), tx('2026/11/03', 'pending')],
    };
    const second = {
      name: 'b.csv',
      transactions: [tx('2026/11/02', 'B'), tx('2026/11/04', 'posted')],
    };
    expect(payees(mergeByDay([first, second]))).toEqual([
      '2026/11/01 A',
      '2026/11/02 B',
      '2026/11/04 posted',
    ]);
  });

  it('breaks a tie on the last date by the number of rows that day', () => {
    const partial = { name: 'a.csv', transactions: [tx('2026/11/10', 'one')] };
    const complete = {
      name: 'b.csv',
      transactions: [tx('2026/11/10', 'one'), tx('2026/11/10', 'two')],
    };
    expect(payees(mergeByDay([partial, complete]))).toEqual(['2026/11/10 one', '2026/11/10 two']);
    expect(payees(mergeByDay([complete, partial]))).toEqual(['2026/11/10 one', '2026/11/10 two']);
  });

  it('breaks a full tie by file name', () => {
    const a = { name: 'a.csv', transactions: [tx('2026/11/10', 'from a')] };
    const b = { name: 'b.csv', transactions: [tx('2026/11/10', 'from b')] };
    expect(payees(mergeByDay([b, a]))).toEqual(['2026/11/10 from a']);
  });

  it('ignores empty files', () => {
    expect(mergeByDay([{ name: 'empty.csv', transactions: [] }])).toEqual([]);
  });
});
