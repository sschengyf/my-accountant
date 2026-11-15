import { normalizeKiwibankDate, parseKiwibank } from './kiwibank';

const HEADER =
  'Account number,Effective Date,Transaction Date,Description,Transaction Code,Particulars,Code,Reference,Other Party Name,Other Party Account Number,Other Party Particulars,Other Party Code,Other Party Reference,Amount,Balance';

const transactionsOf = (...rows: string[]) => {
  const result = parseKiwibank([HEADER, ...rows].join('\n'));
  if (!result.ok) throw new Error(result.error);
  return result.transactions;
};

describe('normalizeKiwibankDate', () => {
  it('converts YYYY-MM-DD to YYYY/MM/DD', () => {
    expect(normalizeKiwibankDate('2026-04-09')).toBe('2026/04/09');
  });
});

describe('parseKiwibank', () => {
  it('normalises dates from YYYY-MM-DD to YYYY/MM/DD', () => {
    const transactions = transactionsOf(
      '00-0000-0000000-00,2026-04-09,2026-04-09,Mock description,EFTPOS,,,, Mock Store,,,,,- 10.00,100.00',
      '00-0000-0000000-00,2026-03-30,2026-03-30,Mock description,EFTPOS,,,,Mock Store,,,,,- 20.00,120.00',
    );
    expect(transactions.map((tx) => tx.Date)).toEqual(['2026/04/09', '2026/03/30']);
  });

  it('uses Other Party Name as Payee when present', () => {
    const [tx] = transactionsOf(
      '00-0000-0000000-00,2026-04-09,2026-04-09,Mock Direct Credit,DIRECT CREDIT,,,,Mock Employer,,,,,500.00,600.00',
    );
    expect(tx.Payee).toBe('Mock Employer');
  });

  it('falls back to Description as Payee when Other Party Name is empty', () => {
    const [tx] = transactionsOf(
      '00-0000-0000000-00,2026-04-09,2026-04-09,Mock ATM Withdrawal,ATM,,,,,,,,,- 50.00,50.00',
    );
    expect(tx.Payee).toBe('Mock ATM Withdrawal');
  });

  it('handles quoted fields containing commas', () => {
    const [tx] = transactionsOf(
      '00-0000-0000000-00,2026-04-09,2026-04-09,"Mock Transfer to A, B",DEBIT TRANSFER,,,,"Mock Person, A",00-0000-0000000-01,,,,- 100.00,0.00',
    );
    expect(tx.Payee).toBe('Mock Person, A');
    expect(tx.Memo).toBe('Mock Transfer to A, B');
  });

  it('maps all columns', () => {
    const [tx] = transactionsOf(
      '00-0000-0000000-00,2026-04-09,2026-04-09,Mock Grocery Shop,EFTPOS ,Shop,Ref,001,Mock Store,,,,,- 30.00,70.00',
    );
    expect(tx).toEqual({
      Date: '2026/04/09',
      'Tran Type': 'EFTPOS',
      Payee: 'Mock Store',
      Memo: 'Mock Grocery Shop Shop Ref 001',
      Amount: '- 30.00',
    });
  });

  it('sets counterpartyAccount from Other Party Account Number', () => {
    const [withAccount, withoutAccount] = transactionsOf(
      '00-0000-0000000-00,2026-04-09,2026-04-09,Mock Transfer,DEBIT TRANSFER,,,,Mock Person,00-0000-0000000-01,,,,- 100.00,0.00',
      '00-0000-0000000-00,2026-04-09,2026-04-09,Mock Shop,EFTPOS,,,,Mock Store,,,,,- 5.00,0.00',
    );
    expect(withAccount.counterpartyAccount).toBe('00-0000-0000000-01');
    expect(withoutAccount).not.toHaveProperty('counterpartyAccount');
  });

  it('rejects a date that is not YYYY-MM-DD', () => {
    const csv = [HEADER, '00-0000-0000000-00,09/04/2026,,Mock,EFTPOS,,,,Mock,,,,,- 1.00,0.00'].join(
      '\n',
    );
    expect(parseKiwibank(csv)).toEqual({ ok: false, error: 'Row 1: unrecognised date.' });
  });
});
