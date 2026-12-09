import { describe, expect, it } from 'vitest';
import type { Status, Summary } from './api-types';
import {
  accountRows,
  busyHint,
  chosenLabel,
  csvFileName,
  csvFiles,
  elapsed,
  fileRows,
  filesBadge,
  historyCards,
  ignoredLine,
  leftOutRows,
  ollamaAnswers,
  ollamaBadge,
  rowsWritten,
  savedLine,
  sourceRows,
  statusBadges,
  summaryCards,
  transfersLine,
} from './format';

const summary = (overrides: Partial<Summary> = {}): Summary => ({
  files: [{ account: 'ANZ go', rows: 9 }],
  sources: { history: 7, review: 2 },
  transfers: { outgoing: 3, paired: 1, incomingReview: 0 },
  leftOut: {},
  warnings: [],
  hints: [],
  saved: 1,
  ...overrides,
});

const status = (overrides: Partial<Status> = {}): Status => ({
  status: [],
  files: [
    { name: 'accounts.json', state: 'loaded' },
    { name: 'history.json', state: 'loaded' },
  ],
  ollama: null,
  ...overrides,
});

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

  it('sums up a categorize result in cards', () => {
    expect(summaryCards(summary())).toEqual([
      { label: 'Rows in the CSV', value: '9' },
      { label: 'To review', value: '2', tone: 'warn' },
      { label: 'Transfers', value: '3', note: '1 paired' },
      { label: 'Files', value: '1 of 1', note: undefined, tone: undefined },
    ]);
    const failed = summaryCards(
      summary({ files: [{ account: 'ANZ go', rows: 9 }, { error: 'x' }], sources: {} }),
    );
    expect(failed[1]).toEqual({ label: 'To review', value: '0', tone: 'ok' });
    expect(failed[3]).toEqual({
      label: 'Files',
      value: '1 of 2',
      note: '1 not processed',
      tone: 'problem',
    });
  });

  it('names files by position, never by name', () => {
    expect(
      fileRows([{ account: 'ANZ go', rows: 9 }, { error: 'No account number found.' }]),
    ).toEqual([
      { position: 1, account: 'ANZ go', rows: 9 },
      { position: 2, error: 'No account number found.' },
    ]);
  });

  it('describes left-out incoming transfers by account', () => {
    expect(leftOutRows({ 'ANZ budget': 1, 'ASB Pool': 2 })).toEqual([
      '1 from ANZ budget',
      '2 from ASB Pool',
    ]);
  });

  it('mentions incoming transfers to review only when there are some', () => {
    expect(transfersLine({ outgoing: 1, paired: 1, incomingReview: 0 })).toBe(
      '1 outgoing transfer, 1 paired in this upload.',
    );
    expect(transfersLine({ outgoing: 5, paired: 4, incomingReview: 2 })).toBe(
      '5 outgoing transfers, 4 paired in this upload, 2 incoming to review.',
    );
  });

  it('says how many statements were kept for the history', () => {
    expect(savedLine(0)).toBe('No new statements kept for the history.');
    expect(savedLine(2)).toBe('2 new statements kept for the next history update.');
  });

  it('names the CSV with the UTC time, as the CLI does', () => {
    expect(csvFileName(new Date('2026-11-29T08:05:09.123Z'))).toBe(
      'money-wiz-20261129-080509Z.csv',
    );
  });

  it('gives each account of a history update a row', () => {
    const labelled = {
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
    expect(
      accountRows([
        { accountDir: 'anz-go', summary: labelled },
        { accountDir: 'anz-new', skipped: 'Not in the ledger yet.' },
        { accountDir: 'asb-pool', error: 'Statement 1 of 2: ...' },
      ]),
    ).toEqual([
      { account: 'anz-go', rows: 10, matched: 8, near: 1, unmatched: 2, tone: 'warn' },
      { account: 'anz-new', note: 'Not in the ledger yet.', tone: 'muted' },
      { account: 'asb-pool', note: 'Statement 1 of 2: ...', tone: 'problem' },
    ]);
  });

  it('shows the history after an update with how each number changed', () => {
    expect(
      historyCards(
        { accounts: 11, merchants: 844, rows: 4100 },
        { accounts: 11, merchants: 859, rows: 4090 },
      ),
    ).toEqual([
      { label: 'Accounts', value: '11', note: 'no change' },
      { label: 'Merchants', value: '859', note: '+15 (was 844)' },
      { label: 'Rows', value: '4090', note: '-10 (was 4100)' },
    ]);
    expect(historyCards(null, { accounts: 1, merchants: 2, rows: 3 })[0].note).toBe('first build');
  });

  it('keeps only CSV files from a drop and counts the others', () => {
    const files = [new File([''], 'a.CSV'), new File([''], 'statement.xlsx')];
    const { csv, ignored } = csvFiles(files);
    expect(csv.map((f) => f.name)).toEqual(['a.CSV']);
    expect(ignoredLine(ignored)).toBe('1 file ignored: not CSV.');
    expect(ignoredLine(2)).toBe('2 files ignored: not CSV.');
    expect(ignoredLine(0)).toBe('');
  });

  it('says how many files are chosen', () => {
    expect(chosenLabel(0, 'statement')).toBe('');
    expect(chosenLabel(1, 'statement')).toBe('1 statement chosen');
    expect(chosenLabel(3, 'statement')).toBe('3 statements chosen');
  });

  it('shows Ollama from the status field: on, not answering, or off', () => {
    expect(ollamaBadge(status({ ollama: { model: 'm', reachable: true } }))).toEqual({
      text: 'Ollama m',
      tone: 'ok',
    });
    expect(ollamaBadge(status({ ollama: { model: 'm', reachable: false } }))).toEqual({
      text: 'Ollama not answering, ONNX only',
      tone: 'warn',
    });
    expect(ollamaBadge(status())).toEqual({ text: 'Ollama off', tone: 'muted' });
  });

  it('flags missing or invalid files from their states, not from the lines', () => {
    expect(filesBadge(status())).toEqual({ text: 'Config and history loaded', tone: 'ok' });
    expect(
      filesBadge(
        status({
          status: ['anything'],
          files: [
            { name: 'accounts.json', state: 'loaded' },
            { name: 'history.json', state: 'missing' },
            { name: 'categories.json', state: 'invalid' },
          ],
        }),
      ),
    ).toEqual({ text: 'history.json missing, categories.json invalid', tone: 'problem' });
  });

  it('shows unknown files as unknown, not as loaded', () => {
    expect(filesBadge(status({ files: [] }))).toEqual({
      text: 'Config state unknown',
      tone: 'muted',
    });
  });

  it('puts the server badge first, or only the error when the server did not answer', () => {
    expect(statusBadges({ ok: true, status: status() }).map((b) => b.text)).toEqual([
      'Server',
      'Ollama off',
      'Config and history loaded',
    ]);
    expect(statusBadges({ ok: false, error: 'Server not reachable.' })).toEqual([
      { text: 'Server not reachable.', tone: 'problem' },
    ]);
  });

  it('mentions the Ollama wait only when Ollama answers', () => {
    const on = { ok: true as const, status: status({ ollama: { model: 'm', reachable: true } }) };
    const down = {
      ok: true as const,
      status: status({ ollama: { model: 'm', reachable: false } }),
    };
    expect(ollamaAnswers(on)).toBe(true);
    expect(ollamaAnswers(down)).toBe(false);
    expect(ollamaAnswers(null)).toBe(false);
    expect(busyHint(61_000, true)).toBe('1:01 · with Ollama this can take up to about 3 minutes');
    expect(busyHint(61_000, false)).toBe('1:01');
  });

  it('shows the elapsed time as m:ss', () => {
    expect(elapsed(0)).toBe('0:00');
    expect(elapsed(42_900)).toBe('0:42');
    expect(elapsed(185_000)).toBe('3:05');
    expect(elapsed(-5)).toBe('0:00');
  });
});
