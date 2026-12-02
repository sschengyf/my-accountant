import { isUnlabelled, parseLedger } from './parse-ledger';

const HEADER =
  '"Name","Current balance","Account","Transfers","Description","Payee","Category","Date","Time","Amount","Currency","Check #"';

const ledger = (...rows: string[]) => ['sep=,', HEADER, ...rows].join('\n');

describe('parseLedger', () => {
  it('skips account summary rows and reads transactions', () => {
    const result = parseLedger(
      ledger(
        '"Mock Account","100.00","","","","","","","","","NZD",""',
        '"","","Mock Account","","Food & Dining:Groceries","Mock Store","Food & Dining ► Groceries","2026/11/10","9:00 AM","-11.00","NZD",""',
        '"","","Mock Account","Other Account","Transfer to Other Account","","","2026/11/12","9:00 AM","-1,020.00","NZD",""',
      ),
    );
    expect(result).toEqual({
      ok: true,
      rows: [
        {
          account: 'Mock Account',
          date: '2026/11/10',
          cents: -1100,
          category: 'Food & Dining > Groceries',
          transfers: '',
        },
        {
          account: 'Mock Account',
          date: '2026/11/12',
          cents: -102000,
          category: '',
          transfers: 'Other Account',
        },
      ],
      invalidRows: [],
    });
  });

  it('reads an export without the sep line', () => {
    const result = parseLedger(
      [HEADER, '"","","A","","","","Bills","2026/11/10","9:00 AM","-1.00","NZD",""'].join('\n'),
    );
    expect(result.ok && result.rows).toHaveLength(1);
  });

  it('sets aside rows with a bad date or amount, with their account, and keeps the rest', () => {
    const result = parseLedger(
      ledger(
        '"","","A","","","","","11/10/26","9:00 AM","-1.00","NZD",""',
        '"","","B","","","","","2026/11/10","9:00 AM","-12.345","NZD",""',
        '"","","C","","","","Bills","2026/11/10","9:00 AM","-1.00","NZD",""',
      ),
    );
    expect(result.ok && result.invalidRows).toEqual([
      { account: 'A', kind: 'date', error: 'MoneyWiz export row 1: date is not YYYY/MM/DD.' },
      { account: 'B', kind: 'amount', error: 'MoneyWiz export row 2: unrecognised amount.' },
    ]);
    expect(result.ok && result.rows.map((row) => row.account)).toEqual(['C']);
  });

  it('reports missing columns', () => {
    expect(parseLedger('Account,Date,Amount\nA,2026/11/10,-1.00')).toEqual({
      ok: false,
      error: 'MoneyWiz export: Missing columns: Name, Transfers, Category.',
    });
  });
});

describe('isUnlabelled', () => {
  it('is true only without both category and transfer account', () => {
    expect(isUnlabelled({ category: '', transfers: '' })).toBe(true);
    expect(isUnlabelled({ category: 'Bills', transfers: '' })).toBe(false);
    expect(isUnlabelled({ category: '', transfers: 'Other Account' })).toBe(false);
  });
});
