import fs from 'fs';
import os from 'os';
import path from 'path';
import { parseCsv } from 'js-bank-statement-core';
import { labelAccount } from './label-account';
import { LedgerRow } from './ledger';

const ANZ_HEADER =
  'Type,Details,Particulars,Code,Reference,Amount,Date,ForeignCurrencyAmount,ConversionCharge';

const ledgerRow = (account: string, date: string, cents: number, category: string): LedgerRow => ({
  account,
  date,
  cents,
  category,
  transfers: '',
});

describe('labelAccount', () => {
  let dataDir: string;

  beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'labeller-data-'));
    fs.mkdirSync(path.join(dataDir, 'raw', 'anz-mock-account'), { recursive: true });
  });

  afterEach(() => fs.rmSync(dataDir, { recursive: true }));

  const writeStatement = (name: string, ...rows: string[]) =>
    fs.writeFileSync(
      path.join(dataDir, 'raw', 'anz-mock-account', name),
      [ANZ_HEADER, ...rows].join('\n'),
    );

  it('merges overlapping statements, matches the account ledger and writes labelled/<dir>.csv', () => {
    writeStatement(
      'a.csv',
      'Eft-Pos,Mock Store,,,,-11.00,10/11/2026,,',
      'Eft-Pos,Partial,,,,-1.00,11/11/2026,,',
    );
    writeStatement(
      'b.csv',
      'Eft-Pos,Mock Cafe,,,,-5.00,11/11/2026,,',
      'Eft-Pos,Mock Shop,,,,-7.00,13/11/2026,,',
    );
    const ledger = [
      ledgerRow('ANZ Mock Account', '2026/11/10', -1100, 'Groceries'),
      ledgerRow('ANZ Mock Account', '2026/11/12', -700, 'Shopping'),
      ledgerRow('Other Account', '2026/11/11', -500, 'Coffee'),
    ];

    const result = labelAccount('anz-mock-account', { rows: ledger, invalidRows: [] }, dataDir);

    expect(result).toEqual({
      ok: true,
      summary: expect.objectContaining({
        statementFiles: 2,
        statementRows: 3,
        exact: 1,
        near: 1,
        unmatched: 1,
        ledgerRows: 2,
        unusedLedgerRows: 0,
        unlabelledLedgerRows: 0,
      }),
    });
    const output = parseCsv(
      fs.readFileSync(path.join(dataDir, 'labelled', 'anz-mock-account.csv'), 'utf-8'),
    );
    expect(output.ok && output.rows.slice(1).map((row) => [row[2], row[5], row[6]])).toEqual([
      ['Mock Store', 'ANZ Mock Account', 'Groceries'],
      ['Mock Cafe', 'ANZ Mock Account', ''],
      ['Mock Shop', 'ANZ Mock Account', 'Shopping'],
    ]);
  });

  it('does not match a ledger row without category or transfer (a balance adjustment)', () => {
    writeStatement('a.csv', 'Interest,Credit Interest,,,,0.42,10/11/2026,,');
    const rows = [ledgerRow('ANZ Mock Account', '2026/11/10', 42, '')];

    const result = labelAccount('anz-mock-account', { rows, invalidRows: [] }, dataDir);

    expect(result).toEqual({
      ok: true,
      summary: expect.objectContaining({
        exact: 0,
        unmatched: 1,
        unmatchedInterest: 1,
        ledgerRows: 0,
        unlabelledLedgerRows: 1,
      }),
    });
  });

  it('rejects a directory without a bank prefix', () => {
    expect(labelAccount('mock-account', { rows: [], invalidRows: [] }, dataDir)).toEqual({
      ok: false,
      error: 'Directory name must start with asb-, anz- or kiwibank-.',
    });
  });

  it('rejects a directory without a matching MoneyWiz account', () => {
    writeStatement('a.csv', 'Eft-Pos,Mock Store,,,,-11.00,10/11/2026,,');
    expect(
      labelAccount(
        'anz-mock-account',
        { rows: [ledgerRow('ANZ Other', '2026/11/10', -1100, 'A')], invalidRows: [] },
        dataDir,
      ),
    ).toEqual({
      ok: false,
      error: 'No MoneyWiz account in raw/moneywiz.csv matches this directory.',
    });
  });

  it('fails the account when one statement cannot be parsed, naming its position only', () => {
    writeStatement('a.csv', 'Eft-Pos,Mock Store,,,,-11.00,10/11/2026,,');
    fs.writeFileSync(
      path.join(dataDir, 'raw', 'anz-mock-account', 'b.csv'),
      'not,a,statement\n1,2,3',
    );
    const result = labelAccount(
      'anz-mock-account',
      { rows: [ledgerRow('ANZ Mock Account', '2026/11/10', -1100, 'A')], invalidRows: [] },
      dataDir,
    );
    expect(result).toEqual({
      ok: false,
      error:
        'Statement 2 of 2 (sorted by file name): Missing columns: Type, Details, Particulars, Code, Reference, Amount, Date.',
    });
    expect(fs.existsSync(path.join(dataDir, 'labelled'))).toBe(false);
  });

  it('fails only the account whose own MoneyWiz rows are invalid', () => {
    writeStatement('a.csv', 'Eft-Pos,Mock Store,,,,-11.00,10/11/2026,,');
    const rows = [ledgerRow('ANZ Mock Account', '2026/11/10', -1100, 'A')];
    const otherInvalid = {
      account: 'Investnow',
      error: 'MoneyWiz export row 9: unrecognised amount.',
    };
    expect(
      labelAccount('anz-mock-account', { rows, invalidRows: [otherInvalid] }, dataDir).ok,
    ).toBe(true);

    const ownInvalid = {
      account: 'ANZ Mock Account',
      error: 'MoneyWiz export row 3: unrecognised amount.',
    };
    expect(labelAccount('anz-mock-account', { rows, invalidRows: [ownInvalid] }, dataDir)).toEqual({
      ok: false,
      error: 'MoneyWiz export row 3: unrecognised amount.',
    });
  });

  it('rejects a directory that matches more than one MoneyWiz account', () => {
    writeStatement('a.csv', 'Eft-Pos,Mock Store,,,,-11.00,10/11/2026,,');
    const rows = [
      ledgerRow('ANZ Mock Account', '2026/11/10', -1100, 'A'),
      ledgerRow('ANZ mock account', '2026/11/10', -1100, 'A'),
    ];
    expect(labelAccount('anz-mock-account', { rows, invalidRows: [] }, dataDir)).toEqual({
      ok: false,
      error: 'More than one MoneyWiz account matches this directory.',
    });
  });
});
