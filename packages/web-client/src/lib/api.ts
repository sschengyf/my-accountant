import type { AccountOutcome, HistoryRefreshed, Status, Summary } from './api-types';

// The server refuses writes without this header (docs/server-api.md): another web page cannot
// send it without a CORS preflight, which the server never allows.
const CLIENT_HEADERS = { 'X-Accountant-Client': '1' };

export const NOT_REACHABLE = 'Server not reachable. Is Docker Desktop running (docker compose ps)?';
export const TOO_SLOW = 'The server took too long to answer. Try fewer statements at a time.';

export type Failure = { ok: false; error: string };
export type StatusResult = { ok: true; status: Status } | Failure;
export type CategorizeResult =
  | { ok: true; summary: Summary; csv: string }
  | (Failure & { summary?: Summary });
export type HistoryResult =
  | ({ ok: true } & HistoryRefreshed)
  | (Failure & { accounts?: AccountOutcome[] });

type Fetch = typeof fetch;
type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Every call ends in a result, never an exception: the server may be down, or nginx may answer
// with an HTML error page instead of JSON (502 or 503 when the server is not running, 504 when
// it took longer than the proxy waits).
async function call(
  fetchFn: Fetch,
  path: string,
  init?: RequestInit,
): Promise<{ ok: true; status: number; body: Json } | Failure> {
  let response: Response;
  try {
    response = await fetchFn(path, init);
  } catch {
    return { ok: false, error: NOT_REACHABLE };
  }
  if (response.status === 413) return { ok: false, error: 'Upload too large.' };
  if (response.status === 502 || response.status === 503)
    return { ok: false, error: NOT_REACHABLE };
  if (response.status === 504) return { ok: false, error: TOO_SLOW };
  const unexpected = {
    ok: false as const,
    error: `Unexpected answer from the server (${response.status}).`,
  };
  try {
    const body: unknown = await response.json();
    return isObject(body) ? { ok: true, status: response.status, body } : unexpected;
  } catch {
    return unexpected;
  }
}

const errorOf = (body: Json, status: number) =>
  typeof body.error === 'string' ? body.error : `Request failed (${status}).`;

export async function getStatus(fetchFn: Fetch = fetch): Promise<StatusResult> {
  const result = await call(fetchFn, '/api/status');
  if (!result.ok) return result;
  if (result.status !== 200) return { ok: false, error: errorOf(result.body, result.status) };
  if (!Array.isArray(result.body.status)) return { ok: false, error: 'Unexpected status answer.' };
  // A server from before `files` existed still answers; the files are then unknown.
  const files = Array.isArray(result.body.files) ? result.body.files : [];
  return { ok: true, status: { ...(result.body as unknown as Status), files } };
}

export async function categorize(files: File[], fetchFn: Fetch = fetch): Promise<CategorizeResult> {
  const body = new FormData();
  files.forEach((file) => body.append('files', file, file.name));
  const result = await call(fetchFn, '/api/categorize', {
    method: 'POST',
    headers: CLIENT_HEADERS,
    body,
  });
  if (!result.ok) return result;
  const summary = result.body.summary as Summary | undefined;
  if (result.status !== 200) {
    return { ok: false, error: errorOf(result.body, result.status), ...(summary && { summary }) };
  }
  if (!summary || typeof result.body.csv !== 'string') {
    return { ok: false, error: 'Unexpected answer from the server: no CSV.' };
  }
  return { ok: true, summary, csv: result.body.csv };
}

export async function refreshHistory(ledger: File, fetchFn: Fetch = fetch): Promise<HistoryResult> {
  const body = new FormData();
  body.append('ledger', ledger, ledger.name);
  const result = await call(fetchFn, '/api/history', {
    method: 'POST',
    headers: CLIENT_HEADERS,
    body,
  });
  if (!result.ok) return result;
  if (result.status !== 200) {
    const accounts = result.body.accounts as AccountOutcome[] | undefined;
    return { ok: false, error: errorOf(result.body, result.status), ...(accounts && { accounts }) };
  }
  if (!Array.isArray(result.body.accounts) || !isObject(result.body.history)) {
    return { ok: false, error: 'Unexpected answer from the server.' };
  }
  return { ok: true, ...(result.body as unknown as HistoryRefreshed) };
}
