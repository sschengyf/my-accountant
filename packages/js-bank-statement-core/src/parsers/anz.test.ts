import { normalizeAnzDate, parseAnz } from './anz';

const HEADER =
  'Type,Details,Particulars,Code,Reference,Amount,Date,ForeignCurrencyAmount,ConversionCharge';

const transactionsOf = (...rows: string[]) => {
  const result = parseAnz([HEADER, ...rows].join('\n'));
  if (!result.ok) throw new Error(result.error);
  return result.transactions;
};

describe('normalizeAnzDate', () => {
  it('converts DD/MM/YYYY to YYYY/MM/DD', () => {
    expect(normalizeAnzDate('09/04/2026')).toBe('2026/04/09');
    expect(normalizeAnzDate('30/03/2026')).toBe('2026/03/30');
  });

  it('passes through strings that are not DD/MM/YYYY', () => {
    expect(normalizeAnzDate('2026/04/09')).toBe('2026/04/09');
    expect(normalizeAnzDate('invalid')).toBe('invalid');
  });
});

describe('parseAnz', () => {
  it('reads dates with day <= 12 as DD/MM', () => {
    const transactions = transactionsOf(
      'Eft-Pos,Mock Store A,4835,,ref,-10.00,09/04/2026,,',
      'Eft-Pos,Mock Store B,4835,,ref,-20.00,30/03/2026,,',
    );
    expect(transactions.map((tx) => tx.Date)).toEqual(['2026/04/09', '2026/03/30']);
  });

  it('maps columns for Eft-Pos (payee from Details)', () => {
    const [tx] = transactionsOf('Eft-Pos,Mock Store,Particulars,Code,Ref123,-10.00,09/04/2026,,');
    expect(tx).toEqual({
      Date: '2026/04/09',
      'Tran Type': 'Eft-Pos',
      Payee: 'Mock Store',
      Memo: 'Particulars Code Ref123',
      Amount: '-10.00',
    });
  });

  it.each([
    ['Visa Purchase', '-25.49'],
    ['Visa Refund', '6.00'],
  ])('maps columns for %s (payee from Code)', (type, amount) => {
    const [tx] = transactionsOf(`${type},4835-****-****-0442  Df,,Greens,,${amount},01/05/2026,,`);
    expect(tx['Tran Type']).toBe(type);
    expect(tx.Payee).toBe('Greens');
    expect(tx.Memo).toBe('4835-****-****-0442  Df');
    expect(tx.Amount).toBe(amount);
  });

  it('trims padding around fields', () => {
    const [tx] = transactionsOf('Transfer,Mock Person,,      004600,,-5.00,01/05/2026,,');
    expect(tx.Memo).toBe('004600');
  });

  it('handles quoted fields containing commas', () => {
    const [tx] = transactionsOf('Eft-Pos,"Mock Store, Branch",,,"Ref, 1",-10.00,09/04/2026,,');
    expect(tx.Payee).toBe('Mock Store, Branch');
    expect(tx.Memo).toBe('Ref, 1');
    expect(tx.Amount).toBe('-10.00');
  });

  it('keeps rows intact when a field contains a stray quote', () => {
    const transactions = transactionsOf(
      'Eft-Pos,Joe 12" Pizza,,,,-10.00,09/04/2026,,',
      'Eft-Pos,Mock Store,,,,-20.00,10/04/2026,,',
    );
    expect(transactions.map((tx) => tx.Payee)).toEqual(['Joe 12" Pizza', 'Mock Store']);
  });

  it('rejects a date that is not DD/MM/YYYY', () => {
    expect(parseAnz([HEADER, 'Eft-Pos,Mock,,,,-1.00,9/04/2026,,'].join('\n'))).toEqual({
      ok: false,
      error: 'Row 1: unrecognised date.',
    });
  });

  it('reports missing columns', () => {
    expect(parseAnz('Type,Details,Amount\nEft-Pos,Mock,-1.00')).toEqual({
      ok: false,
      error: 'Missing columns: Particulars, Code, Reference, Date.',
    });
  });
});
