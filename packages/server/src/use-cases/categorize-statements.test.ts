import type { CategorizeResult, Summary } from 'js-bank-statement-categorizer';
import { memoryStatementStore } from '../../test/memory-stores';
import type { StatementStore } from '../storage';
import { categorizeStatements } from './categorize-statements';
import { statementFileName } from './statement-file-name';

const summary: Summary = {
  files: [{ account: 'ANZ Mock', rows: 1 }],
  sources: { onnx: 1 },
  transfers: { outgoing: 0, paired: 0, incomingReview: 0 },
  leftOut: {},
  warnings: ['history.json missing: history skipped.'],
  hints: [],
};

type Accepted = { file: number; account: string; bank: 'anz' | 'asb'; notUtf8?: boolean };

const categorized = (accepted: Accepted[]) => async (): Promise<CategorizeResult> => ({
  ok: true,
  csv: 'csv',
  summary,
  accepted: accepted.map((a) => ({ notUtf8: false, ...a })),
});

const files = [
  { name: 'unreadable.csv', text: 'not a statement' },
  { name: '01-0000-0000001-00_Transactions.csv', text: 'statement one' },
];

describe('categorizeStatements', () => {
  it('returns the CSV and saves each accepted statement under its account directory', async () => {
    const { store, dirs } = memoryStatementStore();
    const result = await categorizeStatements(files, {
      categorize: categorized([{ file: 1, account: 'ANZ Mock', bank: 'anz' }]),
      statements: store,
    });
    expect(result).toEqual({ ok: true, csv: 'csv', summary: { ...summary, saved: 1 } });
    expect(dirs.get('anz-mock')).toEqual([
      { name: statementFileName('statement one'), text: 'statement one' },
    ]);
  });

  it('does not count a statement that was saved before', async () => {
    const { store } = memoryStatementStore({
      'anz-mock': [{ name: statementFileName('statement one'), text: 'statement one' }],
    });
    const result = await categorizeStatements(files, {
      categorize: categorized([{ file: 1, account: 'ANZ Mock', bank: 'anz' }]),
      statements: store,
    });
    expect(result.summary.saved).toBe(0);
  });

  it('does not save where the labeller would not look, and warns', async () => {
    const { store, dirs } = memoryStatementStore();
    const result = await categorizeStatements(files, {
      categorize: categorized([{ file: 1, account: 'Mock Savings', bank: 'asb' }]),
      statements: store,
    });
    expect(result.ok).toBe(true);
    expect(dirs.size).toBe(0);
    expect(result.summary.warnings).toContain(
      'Mock Savings: statement not saved, the account name must start with the bank name.',
    );
  });

  it('does not keep a statement that was not UTF-8, and warns', async () => {
    const { store, dirs } = memoryStatementStore();
    const result = await categorizeStatements(files, {
      categorize: categorized([{ file: 1, account: 'ANZ Mock', bank: 'anz', notUtf8: true }]),
      statements: store,
    });
    expect(dirs.size).toBe(0);
    expect(result.summary.warnings).toContain('ANZ Mock: statement not saved, it is not UTF-8.');
  });

  it('still returns the CSV when saving fails, with the error code only', async () => {
    const failing: StatementStore = {
      save: () => {
        throw Object.assign(new Error('EACCES: /data/raw/anz-mock/upload.csv'), { code: 'EACCES' });
      },
      list: () => [],
    };
    const result = await categorizeStatements(files, {
      categorize: categorized([{ file: 1, account: 'ANZ Mock', bank: 'anz' }]),
      statements: failing,
    });
    expect(result).toMatchObject({ ok: true, csv: 'csv', summary: { saved: 0 } });
    expect(result.summary.warnings).toContain('ANZ Mock: statement not saved (EACCES).');
  });

  it('saves nothing when no statement could be processed', async () => {
    const { store, dirs } = memoryStatementStore();
    const result = await categorizeStatements(files, {
      categorize: async () => ({ ok: false, summary }),
      statements: store,
    });
    expect(result).toEqual({ ok: false, summary: { ...summary, saved: 0 } });
    expect(dirs.size).toBe(0);
  });
});
