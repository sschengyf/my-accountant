import { describe, expect, it } from 'vitest';
import {
  accountLine,
  chosenLabel,
  csvFileName,
  csvFiles,
  fileLine,
  historyChanges,
  ignoredLine,
  leftOutRows,
  ollamaBadge,
  rowsWritten,
  sourceRows,
  transfersLine,
} from './format';

describe('format', () => {
  it('lists the sources in a fixed order, leaving out empty ones', () => {
    const sources = { review: 2, history: 14, 'account-rule': 5 };
    expect(sourceRows(sources)).toEqual([
      { label: 'Transfers (account rules)', count: 5 },
      { label: 'History', count: 14 },
      { label: 'To review in MoneyWiz', count: 2 },
    ]);
    expect(rowsWritten(sources)).toBe(21);
  });

  it('names files by position, never by name', () => {
    expect(fileLine({ account: 'ANZ go', rows: 9 }, 0)).toBe('File 1: ANZ go, 9 rows');
    expect(fileLine({ error: 'No account number found.' }, 1)).toBe(
      'File 2: not processed. No account number found.',
    );
  });

  it('describes left-out incoming transfers by account', () => {
    expect(leftOutRows({ 'ANZ budget': 1, 'ASB Pool': 2 })).toEqual([
      '1 from ANZ budget',
      '2 from ASB Pool',
    ]);
  });

  it('names the CSV with the UTC time, as the CLI does', () => {
    expect(csvFileName(new Date('2026-11-29T08:05:09.123Z'))).toBe(
      'money-wiz-20261129-080509Z.csv',
    );
  });

  it('describes each account of a history update', () => {
    const summary = {
      statementFiles: 2,
      statementRows: 10,
      exact: 7,
      near: 1,
      ambiguous: 0,
      unmatched: 2,
      unmatchedInterest: 1,
      transfers: 3,
      ledgerRows: 8,
      unusedLedgerRows: 0,
      unlabelledLedgerRows: 0,
    };
    expect(accountLine({ accountDir: 'anz-go', summary })).toBe(
      'anz-go: 10 rows, 8 matched (1 within 3 days), 2 unmatched',
    );
    expect(accountLine({ accountDir: 'anz-new', skipped: 'Not in the ledger yet.' })).toBe(
      'anz-new: skipped. Not in the ledger yet.',
    );
  });

  it('shows the history change, or the new numbers when there was none', () => {
    expect(
      historyChanges(
        { accounts: 11, merchants: 844, rows: 4100 },
        { accounts: 11, merchants: 859, rows: 4090 },
      ),
    ).toEqual([
      { label: 'Accounts', value: '11 → 11' },
      { label: 'Merchants', value: '844 → 859 (+15)' },
      { label: 'Rows', value: '4100 → 4090 (-10)' },
    ]);
    expect(historyChanges(null, { accounts: 1, merchants: 2, rows: 3 })[0].value).toBe('1');
  });

  it('keeps only CSV files from a drop and counts the others', () => {
    const files = [new File([''], 'a.CSV'), new File([''], 'statement.xlsx')];
    const { csv, ignored } = csvFiles(files);
    expect(csv.map((f) => f.name)).toEqual(['a.CSV']);
    expect(ignoredLine(ignored)).toBe('1 file ignored: not CSV.');
    expect(ignoredLine(0)).toBe('');
  });

  it('says how many files are chosen', () => {
    expect(chosenLabel(0, 'statement')).toBe('No statements chosen');
    expect(chosenLabel(1, 'statement')).toBe('1 statement chosen');
    expect(chosenLabel(3, 'statement')).toBe('3 statements chosen');
  });

  it('shows Ollama from the status field: on, not answering, or off', () => {
    const status = (ollama: { model: string; reachable: boolean } | null) => ({
      status: [],
      ollama,
    });
    expect(ollamaBadge(status({ model: 'm', reachable: true }))).toEqual({
      text: 'Ollama on: m',
      ok: true,
    });
    expect(ollamaBadge(status({ model: 'm', reachable: false }))).toEqual({
      text: 'Ollama not answering: ONNX only',
      ok: false,
    });
    expect(ollamaBadge(status(null)).text).toBe('Ollama off: ONNX only');
  });

  it('mentions incoming transfers to review only when there are some', () => {
    expect(transfersLine({ outgoing: 5, paired: 4, incomingReview: 0 })).toBe(
      'Transfers: 5 outgoing, 4 paired in this upload.',
    );
    expect(transfersLine({ outgoing: 5, paired: 4, incomingReview: 2 })).toBe(
      'Transfers: 5 outgoing, 4 paired in this upload, 2 incoming to review.',
    );
  });
});
