import type { TransferDecision } from '../transfers';
import { buildSummary, encodeSummary, IMPORT_HINTS, MAX_SUMMARY_BYTES, Summary } from './summary';

const tx = (Date: string, Amount: string) => ({ Date, Amount });
const category = (source: 'onnx' | 'history' = 'onnx'): TransferDecision => ({
  output: true,
  classification: { kind: 'category', category: 'Groceries', source },
});

describe('buildSummary', () => {
  it('counts sources, transfers, left-out incoming transfers and failed files', () => {
    const summary = buildSummary(
      [
        { account: 'Mock Everyday', rows: 2, notUtf8: false },
        { error: 'No uploaded account in accounts.json has this account number.' },
        { account: 'Mock Savings', rows: 5, notUtf8: false },
      ],
      [
        {
          account: 'Mock Everyday',
          transactions: [tx('2026/11/20', '-5.00'), tx('2026/11/21', '-50.00')],
        },
        {
          account: 'Mock Savings',
          transactions: [
            tx('2026/11/21', '50.00'),
            tx('2026/11/22', '7.00'),
            tx('2026/11/23', '8.00'),
            tx('2026/11/24', '9.00'),
            tx('2026/11/25', '3.00'),
          ],
        },
      ],
      [
        [
          category(),
          {
            output: true,
            classification: { kind: 'transfer', account: 'Mock Savings', source: 'account-rule' },
            paired: true,
          },
        ],
        [
          { output: false, from: ['Mock Everyday'], paired: true },
          { output: false, from: ['Mock Everyday', 'Mock Bills'] },
          { output: false, from: ['Mock Bills'] },
          {
            output: true,
            classification: {
              kind: 'review',
              source: 'review',
              reason: 'history-single-transfer',
              suggestion: { kind: 'transfer', accounts: ['Mock Bills'] },
            },
          },
          {
            output: true,
            classification: { kind: 'review', source: 'review', reason: 'possible-transfer' },
          },
        ],
      ],
      ['history.json missing: history skipped.'],
    );
    expect(summary).toEqual({
      files: [
        { account: 'Mock Everyday', rows: 2 },
        { error: 'No uploaded account in accounts.json has this account number.' },
        { account: 'Mock Savings', rows: 5 },
      ],
      sources: { 'account-rule': 1, onnx: 1, review: 2 },
      transfers: { outgoing: 1, paired: 1, incomingReview: 2 },
      leftOut: { 'Mock Bills': 1, 'Mock Everyday': 1, 'one of the uploaded accounts': 1 },
      warnings: ['history.json missing: history skipped.'],
      hints: [
        ...IMPORT_HINTS,
        "Incoming transfers left out: make sure the other account's outgoing transfer is or will be imported.",
      ],
    });
  });

  it('warns about files that were not UTF-8 and about overlapping files of one account', () => {
    const summary = buildSummary(
      [
        { account: 'Mock Everyday', rows: 3, notUtf8: false },
        { account: 'Mock Everyday', rows: 2, notUtf8: true },
      ],
      [
        {
          account: 'Mock Everyday',
          transactions: [
            tx('2026/11/20', '-1.00'),
            tx('2026/11/21', '-1.00'),
            tx('2026/11/22', '-1.00'),
          ],
        },
      ],
      [[category(), category(), category()]],
      [],
    );
    expect(summary.warnings).toEqual([
      'File 2 (Mock Everyday): not UTF-8, some characters were replaced.',
      'Mock Everyday: 2 rows of overlapping files were written once.',
    ]);
  });

  it('warns when every written date has a day of 12 or less, ignoring rows left out', () => {
    const files = [{ account: 'Mock Everyday', rows: 2, notUtf8: false }];
    const statements = [
      {
        account: 'Mock Everyday',
        transactions: [tx('2026/11/12', '-1.00'), tx('2026/11/20', '1.00')],
      },
    ];
    const low = buildSummary(
      files,
      statements,
      [[category(), { output: false, from: ['Mock Savings'] }]],
      [],
    );
    expect(low.warnings).toEqual([
      'Every date has a day of 12 or less: check the date format (YYYY-MM-DD) when importing.',
    ]);
    const mixed = buildSummary(files, statements, [[category(), category()]], []);
    expect(mixed.warnings).toEqual([]);
    expect(mixed.hints).toEqual(IMPORT_HINTS);
  });

  it('reports failed files only when nothing could be processed', () => {
    expect(buildSummary([{ error: 'Not a CSV file.' }], [], [], [])).toMatchObject({
      files: [{ error: 'Not a CSV file.' }],
      sources: {},
      warnings: [],
    });
  });
});

describe('encodeSummary', () => {
  const summary = (overrides: Partial<Summary> = {}): Summary => ({
    files: [{ account: 'Mock Everyday', rows: 1 }],
    sources: { onnx: 1 },
    transfers: { outgoing: 0, paired: 0, incomingReview: 0 },
    leftOut: {},
    warnings: [],
    hints: IMPORT_HINTS,
    ...overrides,
  });

  it('is JSON with characters outside ASCII escaped', () => {
    const json = encodeSummary(summary({ files: [{ account: 'Café', rows: 1 }] }));
    expect(json).toMatch(/^[ -~]+$/);
    expect(JSON.parse(json).files[0].account).toBe('Café');
  });

  it('drops hints, then file details, to stay under the limit', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ account: `Mock Account ${i}`, rows: 1 }));
    const json = encodeSummary(summary({ files: many }));
    expect(json.length).toBeLessThanOrEqual(MAX_SUMMARY_BYTES);
    expect(JSON.parse(json)).toMatchObject({
      files: { processed: 200, failed: 0 },
      hints: [],
      sources: { onnx: 1 },
      truncated: true,
    });
  });

  it('keeps only the file counts when even that is too long', () => {
    const warnings = Array.from({ length: 300 }, (_, i) => `Mock warning ${i}`);
    expect(JSON.parse(encodeSummary(summary({ warnings })))).toEqual({
      files: { processed: 1, failed: 0 },
      truncated: true,
    });
  });
});
