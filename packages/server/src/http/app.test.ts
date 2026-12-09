import type { Server } from 'http';
import type { AddressInfo } from 'net';
import type { Summary } from 'js-bank-statement-categorizer';
import { AppDeps, createApp } from './app';

const summary: Summary = {
  files: [{ account: 'ANZ Mock', rows: 1 }],
  sources: { onnx: 1 },
  transfers: { outgoing: 0, paired: 0, incomingReview: 0 },
  leftOut: {},
  warnings: [],
  hints: [],
};

const deps = (overrides: Partial<AppDeps> = {}): AppDeps => ({
  categorizeStatements: async () => ({ ok: true, csv: 'csv', summary: { ...summary, saved: 1 } }),
  refreshHistory: () => ({
    ok: true,
    accounts: [],
    history: { before: null, after: { accounts: 1, merchants: 2, rows: 3 } },
  }),
  status: async () => ({
    status: ['history.json: loaded'],
    files: [{ name: 'history.json', state: 'loaded' }],
    ollama: { model: 'mock-model', reachable: false },
  }),
  log: () => {},
  ...overrides,
});

const CLIENT = { 'X-Accountant-Client': '1' };

const form = (field: string, ...texts: string[]) => {
  const body = new FormData();
  texts.forEach((text, i) => body.append(field, new Blob([text]), `file-${i}.csv`));
  return body;
};

describe('createApp', () => {
  let server: Server;
  let base: string;

  const start = (appDeps: AppDeps) =>
    new Promise<void>((resolve) => {
      server = createApp(appDeps).listen(0, '127.0.0.1', () => {
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        resolve();
      });
    });

  afterEach(() => new Promise((resolve) => server.close(resolve)));

  it('reports the status', async () => {
    await start(deps());
    const response = await fetch(`${base}/api/status`);
    expect(await response.json()).toEqual({
      status: ['history.json: loaded'],
      files: [{ name: 'history.json', state: 'loaded' }],
      ollama: { model: 'mock-model', reachable: false },
    });
  });

  it('categorizes statements into JSON with the summary and the CSV', async () => {
    const received: string[] = [];
    await start(
      deps({
        categorizeStatements: async (files) => {
          received.push(...files.map((file) => file.text));
          return { ok: true, csv: 'csv', summary: { ...summary, saved: 2 } };
        },
      }),
    );
    const response = await fetch(`${base}/api/categorize`, {
      method: 'POST',
      headers: CLIENT,
      body: form('files', 'one', 'two'),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ summary: { ...summary, saved: 2 }, csv: 'csv' });
    expect(received).toEqual(['one', 'two']);
  });

  it('answers 400 with the summary when no statement could be processed', async () => {
    await start(
      deps({
        categorizeStatements: async () => ({ ok: false, summary: { ...summary, saved: 0 } }),
      }),
    );
    const response = await fetch(`${base}/api/categorize`, {
      method: 'POST',
      headers: CLIENT,
      body: form('files', 'one'),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ summary: { saved: 0 } });
  });

  it.each([
    ['without the client header', {}],
    ['from another origin', { ...CLIENT, Origin: 'https://example.com' }],
  ])('refuses a write request %s', async (_, headers) => {
    let called = false;
    await start(deps({ refreshHistory: () => ((called = true), deps().refreshHistory('')) }));
    const response = await fetch(`${base}/api/history`, {
      method: 'POST',
      headers,
      body: form('ledger', 'ledger'),
    });
    expect(response.status).toBe(403);
    expect(called).toBe(false);
  });

  it('accepts a write request from the local web client origin', async () => {
    await start(deps());
    const response = await fetch(`${base}/api/history`, {
      method: 'POST',
      headers: { ...CLIENT, Origin: 'http://localhost:8080' },
      body: form('ledger', 'ledger'),
    });
    expect(response.status).toBe(200);
  });

  it('refreshes the history from the uploaded ledger', async () => {
    const ledgers: string[] = [];
    await start(
      deps({ refreshHistory: (ledger) => (ledgers.push(ledger), deps().refreshHistory(ledger)) }),
    );
    const response = await fetch(`${base}/api/history`, {
      method: 'POST',
      headers: CLIENT,
      body: form('ledger', 'the ledger'),
    });
    expect(await response.json()).toMatchObject({ ok: true, history: { after: { rows: 3 } } });
    expect(ledgers).toEqual(['the ledger']);
  });

  it.each([
    ['invalid', 400],
    ['not-updated', 422],
  ] as const)('answers a %s refresh with %i', async (reason, status) => {
    await start(
      deps({
        refreshHistory: () =>
          reason === 'invalid'
            ? { ok: false, reason, error: 'bad' }
            : { ok: false, reason, error: 'History not updated: bad', accounts: [] },
      }),
    );
    const response = await fetch(`${base}/api/history`, {
      method: 'POST',
      headers: CLIENT,
      body: form('ledger', 'ledger'),
    });
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ ok: false, reason });
  });

  it('rejects a ledger over the size limit with a JSON 400', async () => {
    await start(deps());
    const response = await fetch(`${base}/api/history`, {
      method: 'POST',
      headers: CLIENT,
      body: form('ledger', 'x'.repeat(20 * 1024 * 1024 + 1)),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Upload rejected: File too large.' });
  });

  it('no longer serves /upload, the retired Slack bot endpoint', async () => {
    await start(deps());
    const response = await fetch(`${base}/upload`, { method: 'POST', body: form('files', 'one') });
    expect(response.status).toBe(404);
  });

  it('takes statements from the files field only', async () => {
    await start(deps());
    const response = await fetch(`${base}/api/categorize`, {
      method: 'POST',
      headers: CLIENT,
      body: form('file', 'one'),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Upload rejected: Unexpected file field.' });
  });

  it('logs an unexpected error by name and code only and answers 500', async () => {
    const lines: string[] = [];
    await start(
      deps({
        log: (line) => lines.push(line),
        refreshHistory: () => {
          throw Object.assign(new Error('ENOSPC: /data/raw/01-0000-0000001-00.csv'), {
            code: 'ENOSPC',
          });
        },
      }),
    );
    const response = await fetch(`${base}/api/history`, {
      method: 'POST',
      headers: CLIENT,
      body: form('ledger', 'ledger'),
    });
    expect(response.status).toBe(500);
    expect(lines).toEqual(['POST /api/history failed: Error (ENOSPC)']);
  });
});
