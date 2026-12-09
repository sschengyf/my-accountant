import { describe, expect, it } from 'vitest';
import { categorize, getStatus, NOT_REACHABLE, refreshHistory, TOO_SLOW } from './api';

type Call = { path: string; init?: RequestInit };

const fakeFetch = (status: number, body: unknown, calls: Call[] = []) =>
  (async (path: string, init?: RequestInit) => {
    calls.push({ path, init });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as typeof fetch;

const down = (async () => {
  throw new TypeError('fetch failed');
}) as typeof fetch;

const summary = {
  files: [{ account: 'ANZ Mock', rows: 1 }],
  sources: { history: 1 },
  transfers: { outgoing: 0, paired: 0, incomingReview: 0 },
  leftOut: {},
  warnings: [],
  hints: [],
  saved: 1,
};

const statement = new File(['Type,Details'], '01-0000-0000001-00_Transactions.csv');

describe('getStatus', () => {
  it('returns the status', async () => {
    const status = {
      status: ['history.json: loaded'],
      files: [{ name: 'history.json', state: 'loaded' }],
      ollama: null,
    };
    expect(await getStatus(fakeFetch(200, status))).toEqual({ ok: true, status });
  });

  it('says when the server cannot be reached, also when nginx answers for it', async () => {
    expect(await getStatus(down)).toEqual({ ok: false, error: NOT_REACHABLE });
    expect(await getStatus(fakeFetch(502, '<html>Bad Gateway</html>'))).toEqual({
      ok: false,
      error: NOT_REACHABLE,
    });
  });

  it('takes a status without files from an older server, with no files known', async () => {
    expect(await getStatus(fakeFetch(200, { status: ['x'], ollama: null }))).toEqual({
      ok: true,
      status: { status: ['x'], files: [], ollama: null },
    });
  });

  it('reports a refused or malformed status answer', async () => {
    expect(await getStatus(fakeFetch(403, { error: 'Forbidden' }))).toEqual({
      ok: false,
      error: 'Forbidden',
    });
    expect((await getStatus(fakeFetch(200, null))).ok).toBe(false);
  });
});

describe('categorize', () => {
  it('posts the statements with the client header and returns the summary and CSV', async () => {
    const calls: Call[] = [];
    const result = await categorize([statement], fakeFetch(200, { summary, csv: 'csv' }, calls));
    expect(result).toEqual({ ok: true, summary, csv: 'csv' });
    expect(calls[0].path).toBe('/api/categorize');
    expect(calls[0].init?.headers).toEqual({ 'X-Accountant-Client': '1' });
    const sent = (calls[0].init?.body as FormData).getAll('files') as File[];
    expect(sent.map((file) => file.name)).toEqual([statement.name]);
  });

  it('keeps the summary when no statement could be processed', async () => {
    const body = { error: 'No statement could be processed.', summary };
    expect(await categorize([statement], fakeFetch(400, body))).toEqual({
      ok: false,
      error: 'No statement could be processed.',
      summary,
    });
  });

  it('turns a proxy error page or a too large upload into a message', async () => {
    expect(await categorize([statement], fakeFetch(504, '<html>Gateway Timeout</html>'))).toEqual({
      ok: false,
      error: TOO_SLOW,
    });
    expect(await categorize([statement], fakeFetch(500, '<html>'))).toEqual({
      ok: false,
      error: 'Unexpected answer from the server (500).',
    });
    expect(await categorize([statement], fakeFetch(413, '<html>'))).toEqual({
      ok: false,
      error: 'Upload too large.',
    });
  });

  it('refuses a 200 without a CSV, and a 400 without a summary', async () => {
    expect((await categorize([statement], fakeFetch(200, { summary }))).ok).toBe(false);
    expect(await categorize([statement], fakeFetch(400, { error: 'No file uploaded.' }))).toEqual({
      ok: false,
      error: 'No file uploaded.',
    });
  });
});

describe('refreshHistory', () => {
  const ledger = new File(['Name,Account'], 'moneywiz.csv');

  it('posts the ledger and returns the accounts and history change', async () => {
    const calls: Call[] = [];
    const body = {
      ok: true,
      accounts: [],
      history: { before: null, after: { accounts: 1, merchants: 2, rows: 3 } },
    };
    expect(await refreshHistory(ledger, fakeFetch(200, body, calls))).toEqual(body);
    expect(calls[0].path).toBe('/api/history');
    expect(calls[0].init?.headers).toEqual({ 'X-Accountant-Client': '1' });
    expect((calls[0].init?.body as FormData).get('ledger')).toBeInstanceOf(File);
  });

  it('returns the error of an invalid ledger', async () => {
    const body = { ok: false, reason: 'invalid', error: 'ANZ go is not in the ledger.' };
    expect(await refreshHistory(ledger, fakeFetch(400, body))).toEqual({
      ok: false,
      error: 'ANZ go is not in the ledger.',
    });
  });

  it('returns the error and the accounts when nothing changed', async () => {
    const accounts = [{ accountDir: 'anz-mock', error: 'Statement 1 of 1: bad.' }];
    const body = {
      ok: false,
      reason: 'not-updated',
      error: 'Nothing changed: 1 account(s)',
      accounts,
    };
    expect(await refreshHistory(ledger, fakeFetch(422, body))).toEqual({
      ok: false,
      error: 'Nothing changed: 1 account(s)',
      accounts,
    });
  });
});
