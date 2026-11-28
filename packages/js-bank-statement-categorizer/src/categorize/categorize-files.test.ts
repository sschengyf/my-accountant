import { CategoriesConfig, parseCsv } from 'js-bank-statement-core';
import type { Classifier } from '../classifiers';
import { AccountsConfig } from '../config';
import { FileState } from '../files';
import { categorizeFiles, CategorizeDeps } from './categorize-files';

const loaded = <T>(value: T): FileState<T> => ({ status: 'loaded', value });

const ASB_HEADER = [
  'Bank 12; Branch 3456; Account 0000001-00 (Mock Account)',
  'Ledger Balance : 100.00 as of 20261124',
  'Date,Unique Id,Tran Type,Cheque Number,Payee,Memo,Amount',
];
const asb = (...rows: string[]) => [...ASB_HEADER, ...rows].join('\n');
const kiwibank = (...rows: string[]) =>
  [
    'Account number,Effective Date,Transaction Date,Description,Transaction Code,Particulars,Code,Reference,Other Party Name,Other Party Account Number,Other Party Particulars,Other Party Code,Other Party Reference,Amount,Balance',
    ...rows,
  ].join('\n');

const sources = {
  accounts: loaded<AccountsConfig>({
    accounts: [
      {
        moneyWizName: 'Mock Company',
        bank: 'asb',
        accountNumber: '12-3456-0000001-00',
        identifiers: ['12-3456-0000001-00'],
      },
      {
        moneyWizName: 'Mock Everyday',
        bank: 'kiwibank',
        accountNumber: '38-0000-0000002-00',
        identifiers: ['38-0000-0000002-00'],
      },
    ],
  }),
  categories: loaded<CategoriesConfig>({
    categories: [{ name: 'Groceries' }, { name: 'Interest' }],
    aliases: {},
  }),
  history: { status: 'missing' } as const,
};

const deps = (calls: string[] = []): CategorizeDeps => ({
  loadSources: () => sources,
  classifiersForUpload: () => ({
    layer3For: (bank) => ({
      classifier: {
        name: 'onnx',
        classify: async (transactions) => {
          calls.push(bank);
          return {
            ok: true,
            predictions: transactions.map(() => ({
              source: 'onnx' as const,
              category: 'Groceries',
              probability: 0.9,
            })),
          };
        },
      },
    }),
    warnings: [],
  }),
});

const rowsOf = (csv: string) => {
  const parsed = parseCsv(csv);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.rows;
};

describe('categorizeFiles', () => {
  it('writes one CSV for several banks, each with its own classifier, and pairs transfers', async () => {
    const calls: string[] = [];
    const result = await categorizeFiles(
      [
        {
          name: 'Export.csv',
          text: asb(
            '2026/11/20,1,EFTPOS,,Mock Store,,-12.30',
            '2026/11/21,2,TFR OUT,,To 38-0000-0000002-00,,-50.00',
          ),
        },
        {
          name: '38-0000-0000002-00_x.csv',
          text: kiwibank(
            '38-0000-0000002-00,2026-11-21,2026-11-21,Transfer,CREDIT TRANSFER,,,,Mock Company,12-3456-0000001-00,,,,50.00,50.00',
          ),
        },
      ],
      deps(calls),
    );
    if (!result.ok) throw new Error(JSON.stringify(result.summary));
    expect(rowsOf(result.csv).slice(1)).toEqual([
      ['Mock Company', '', '', 'Mock Store', 'Groceries', '2026-11-20', '9:00 AM', '-12.30', 'NZD'],
      [
        'Mock Company',
        'Mock Everyday',
        '',
        'To 38-0000-0000002-00',
        '',
        '2026-11-21',
        '9:00 AM',
        '-50.00',
        'NZD',
      ],
    ]);
    expect(calls).toEqual(['asb']);
    expect(result.accepted).toEqual([
      { file: 0, account: 'Mock Company', bank: 'asb', notUtf8: false },
      { file: 1, account: 'Mock Everyday', bank: 'kiwibank', notUtf8: false },
    ]);
    expect(result.summary).toMatchObject({
      files: [
        { account: 'Mock Company', rows: 2 },
        { account: 'Mock Everyday', rows: 1 },
      ],
      transfers: { outgoing: 1, paired: 1, incomingReview: 0 },
      leftOut: { 'Mock Company': 1 },
    });
  });

  it('processes the files it can and reports the others', async () => {
    const result = await categorizeFiles(
      [
        { name: 'anz.csv', text: 'Date,Amount,Type,Details\n01/11/2026,-1.00,Eft-Pos,Mock' },
        { name: 'Export.csv', text: asb('2026/11/20,1,EFTPOS,,Mock Store,,-12.30') },
      ],
      deps(),
    );
    if (!result.ok) throw new Error(JSON.stringify(result.summary));
    expect(result.accepted).toEqual([
      { file: 1, account: 'Mock Company', bank: 'asb', notUtf8: false },
    ]);
    expect(result.summary.files).toEqual([
      {
        error: 'No account number found. For ANZ, upload the file with the name the bank gave it.',
      },
      { account: 'Mock Company', rows: 1 },
    ]);
  });

  it('reports a statement that is identified but cannot be parsed, by account', async () => {
    const result = await categorizeFiles([{ name: 'Export.csv', text: ASB_HEADER[0] }], deps());
    expect(result).toEqual({
      ok: false,
      summary: expect.objectContaining({
        files: [{ error: 'Mock Company: Header row not found.' }],
      }),
    });
  });

  it('cannot match statements without accounts.json', async () => {
    const without = {
      ...deps(),
      loadSources: () => ({ ...sources, accounts: { status: 'missing' as const } }),
    };
    const result = await categorizeFiles(
      [{ name: 'Export.csv', text: asb('2026/11/20,1,EFTPOS,,Mock Store,,-12.30') }],
      without,
    );
    expect(result.ok).toBe(false);
    expect(result.summary.files).toEqual([
      {
        error: 'accounts.json is missing or invalid, so statements cannot be matched to accounts.',
      },
    ]);
  });

  it('merges overlapping files of one account by day and warns about it', async () => {
    const early = asb(
      '2026/11/20,1,EFTPOS,,Mock Store,,-1.00',
      '2026/11/21,2,EFTPOS,,Mock Cafe,,-2.00',
    );
    const late = asb(
      '2026/11/21,2,EFTPOS,,Mock Cafe,,-2.00',
      '2026/11/22,3,EFTPOS,,Mock Shop,,-3.00',
    );
    const result = await categorizeFiles(
      [
        { name: 'a.csv', text: early },
        { name: 'b.csv', text: late },
      ],
      deps(),
    );
    if (!result.ok) throw new Error(JSON.stringify(result.summary));
    expect(
      rowsOf(result.csv)
        .slice(1)
        .map((row) => row[5]),
    ).toEqual(['2026-11-20', '2026-11-21', '2026-11-22']);
    expect(result.summary.files).toEqual([
      { account: 'Mock Company', rows: 2 },
      { account: 'Mock Company', rows: 2 },
    ]);
    expect(result.summary.warnings).toEqual([
      'history.json missing: history skipped.',
      'Mock Company: 1 rows of overlapping files were written once.',
    ]);
  });

  it('reports a failing classifier as a warning and sends its rows to review', async () => {
    const failing: CategorizeDeps = {
      ...deps(),
      classifiersForUpload: () => ({
        layer3For: () => ({
          classifier: {
            name: 'onnx',
            classify: async () => ({ ok: false, error: 'model failed to load' }),
          },
        }),
        warnings: ['Ollama not configured: ONNX only.'],
      }),
    };
    const result = await categorizeFiles(
      [{ name: 'Export.csv', text: asb('2026/11/20,1,EFTPOS,,Mock Store,,-12.30') }],
      failing,
    );
    if (!result.ok) throw new Error(JSON.stringify(result.summary));
    expect(result.summary.warnings).toEqual([
      'Ollama not configured: ONNX only.',
      'history.json missing: history skipped.',
      'onnx: model failed to load.',
    ]);
    expect(result.summary.sources).toEqual({ review: 1 });
  });

  it('reads the sources and makes the classifiers once per upload', async () => {
    let loads = 0;
    let uploads = 0;
    const counting: CategorizeDeps = {
      loadSources: () => (loads++, sources),
      classifiersForUpload: () => (uploads++, deps().classifiersForUpload()),
    };
    const files = [
      { name: 'Export.csv', text: asb('2026/11/20,1,EFTPOS,,Mock Store,,-12.30') },
      {
        name: 'statement.csv',
        text: kiwibank(
          '38-0000-0000002-00,2026-11-20,2026-11-20,Mock Shop,EFTPOS,,,,,,,,,-4.00,10.00',
        ),
      },
    ];
    await categorizeFiles(files, counting);
    await categorizeFiles(files, counting);
    expect([loads, uploads]).toEqual([2, 2]);
  });

  it('flags a file that was not UTF-8', async () => {
    const result = await categorizeFiles(
      [{ name: 'Export.csv', text: asb('2026/11/20,1,EFTPOS,,Caf\uFFFD,,-12.30') }],
      deps(),
    );
    expect(result.summary.warnings).toContain(
      'File 1 (Mock Company): not UTF-8, some characters were replaced.',
    );
    expect(result.ok && result.accepted[0].notUtf8).toBe(true);
  });
});
