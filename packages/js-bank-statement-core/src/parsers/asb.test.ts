import { parseAsb } from './asb';

const METADATA = [
  'Created date / time : 01 January 2026 / 00:00:00',
  'Bank 00; Branch 0000; Account 0000000-00 (Test Account)',
  'From date 20260323',
  'To date 20260409',
  'Avail Bal : 100.00 as of 20260408',
  'Ledger Balance : 100.00 as of 20260409',
];
const HEADER = 'Date,Unique Id,Tran Type,Cheque Number,Payee,Memo,Amount';

const asbCsv = (...rows: string[]) => [...METADATA, HEADER, '', ...rows].join('\n');

const transactionsOf = (text: string) => {
  const result = parseAsb(text);
  if (!result.ok) throw new Error(result.error);
  return result.transactions;
};

describe('parseAsb', () => {
  it('skips metadata rows and parses data after Ledger Balance', () => {
    const transactions = transactionsOf(
      asbCsv(
        '2026/03/23,0000000001,EFTPOS,,"Mock Store A","EFTPOS",-10.00',
        '2026/04/09,0000000002,D/D,,"Mock Store B","Monthly mock",-20.00',
      ),
    );
    expect(transactions).toHaveLength(2);
  });

  it('maps columns and keeps dates as YYYY/MM/DD', () => {
    const [tx] = transactionsOf(
      asbCsv('2026/03/23,0000000001,EFTPOS,,"Mock Store A","EFTPOS",-10.00'),
    );
    expect(tx).toEqual({
      Date: '2026/03/23',
      'Tran Type': 'EFTPOS',
      Payee: 'Mock Store A',
      Memo: 'EFTPOS',
      Amount: '-10.00',
    });
  });

  it('handles quoted fields containing commas', () => {
    const [tx] = transactionsOf(
      asbCsv('2026/03/23,0000000001,EFTPOS,,"Mock Store, Branch","Ref, 1",-10.00'),
    );
    expect(tx.Payee).toBe('Mock Store, Branch');
    expect(tx.Memo).toBe('Ref, 1');
  });

  it('rejects a date that is not YYYY/MM/DD', () => {
    expect(parseAsb(asbCsv('23/03/2026,1,EFTPOS,,"A","B",-1.00'))).toEqual({
      ok: false,
      error: 'Row 1: unrecognised date.',
    });
  });

  it.each(['', 'n/a'])('rejects a row whose amount is %j', (amount) => {
    expect(
      parseAsb(
        asbCsv('2026/03/23,1,EFTPOS,,"A","B",-1.00', `2026/03/24,2,EFTPOS,,"A","B",${amount}`),
      ),
    ).toEqual({
      ok: false,
      error: 'Row 2: unrecognised amount.',
    });
  });

  it('fails without a Ledger Balance line', () => {
    expect(parseAsb([HEADER, '2026/03/23,1,EFTPOS,,"A","B",-1.00'].join('\n'))).toEqual({
      ok: false,
      error: 'Header row not found.',
    });
  });
});
