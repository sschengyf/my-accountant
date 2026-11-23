import { statementAccountNumbers } from './statement-account';

const ASB = [
  'Created date / time : 01 January 2026 / 00:00:00',
  'Bank 12; Branch 3456; Account 0000001-00 (Mock Account)',
  'Ledger Balance : 100.00 as of 20260409',
  'Date,Unique Id,Tran Type,Cheque Number,Payee,Memo,Amount',
  '2026/04/01,1,EFTPOS,,Mock Store,,-1.00',
].join('\n');

const KIWIBANK_HEADER = 'Account number,Effective Date,Description,Amount';
const kiwibank = (...accounts: string[]) =>
  [KIWIBANK_HEADER, ...accounts.map((a) => `${a},2026-04-01,Mock Store,-1.00`)].join('\n');

const ANZ = 'Date,Amount,Type,Details\n01/04/2026,-1.00,Eft-Pos,Mock Store';

const numbersOf = (text: string, fileName: string) => {
  const result = statementAccountNumbers(text, fileName);
  if (!result.ok) throw new Error(result.error);
  return result.accountNumbers;
};

describe('statementAccountNumbers', () => {
  it('reads the ASB metadata line', () => {
    expect(numbersOf(ASB, 'Export.csv')).toEqual(['12-3456-0000001-00']);
  });

  it('reads the Kiwibank Account number column and the file name', () => {
    expect(
      numbersOf(kiwibank('38-0000-0000001-00', '38-0000-0000001-00'), '38-0000-0000001-00_x.csv'),
    ).toEqual(['38-0000-0000001-00', '38-0000-0000001-00']);
  });

  it('skips empty Kiwibank cells and counts another suffix as the same account', () => {
    expect(numbersOf(kiwibank('38-0000-0000001-00', '', '38-0000-0000001-000'), 'x.csv')).toEqual([
      '38-0000-0000001-00',
    ]);
  });

  it('fails when the Kiwibank column has more than one account', () => {
    expect(
      statementAccountNumbers(kiwibank('38-0000-0000001-00', '38-0000-0000002-00'), 'x.csv'),
    ).toEqual({ ok: false, error: 'The Account number column has more than one account.' });
  });

  it('reads an ANZ account from the file name only, without folders', () => {
    expect(numbersOf(ANZ, 'uploads/01-0000-0000001-00_Transactions_2026-04-01.csv')).toEqual([
      '01-0000-0000001-00',
    ]);
    expect(numbersOf(ANZ, 'C:\\files\\01-0000-0000001-00_Transactions.csv')).toEqual([
      '01-0000-0000001-00',
    ]);
  });

  it('finds nothing in a renamed ANZ file', () => {
    expect(numbersOf(ANZ, 'anz-go.csv')).toEqual([]);
    expect(numbersOf(ANZ, '20260401.csv')).toEqual([]);
  });

  it('stops the file name account at the NZ shape', () => {
    expect(numbersOf(ANZ, '01-0000-0000001-00-2026-04-01.csv')).toEqual(['01-0000-0000001-00']);
    expect(numbersOf(ANZ, '010000000000100_x.csv')).toEqual(['010000000000100']);
  });
});
