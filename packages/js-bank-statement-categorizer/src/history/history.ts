import { Parsed } from '../files';

// data/history.json: per account and merchant key, how often each category or transfer
// account was recorded.
export const HISTORY_VERSION = 1;

export type Counts = Record<string, number>;
export type HistoryEntry = { categories: Counts; transfers: Counts };
export type History = {
  version: typeof HISTORY_VERSION;
  accounts: Record<string, Record<string, HistoryEntry>>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isCounts = (value: unknown): value is Counts =>
  isRecord(value) &&
  Object.values(value).every((n) => typeof n === 'number' && Number.isInteger(n) && n > 0);

// An entry with no counts at all has nothing to look up; build-history never writes one.
const isEntry = (value: unknown): value is HistoryEntry =>
  isRecord(value) &&
  isCounts(value.categories) &&
  isCounts(value.transfers) &&
  Object.keys(value.categories).length + Object.keys(value.transfers).length > 0;

// Validates parsed JSON from history.json. Errors never quote merchant keys.
export function parseHistory(json: unknown): Parsed<History> {
  if (!isRecord(json) || json.version !== HISTORY_VERSION) {
    return { ok: false, error: `expected version ${HISTORY_VERSION}; run build-history again` };
  }
  if (!isRecord(json.accounts)) return { ok: false, error: '"accounts" must be an object' };
  for (const [account, merchants] of Object.entries(json.accounts)) {
    if (!isRecord(merchants) || !Object.values(merchants).every(isEntry)) {
      return { ok: false, error: `entries for "${account}" are malformed` };
    }
  }
  return { ok: true, value: json as History };
}

export function historyStats(history: History) {
  const merchants = Object.values(history.accounts).flatMap((byKey) => Object.values(byKey));
  const sum = (counts: Counts) => Object.values(counts).reduce((a, b) => a + b, 0);
  return {
    accounts: Object.keys(history.accounts).length,
    merchants: merchants.length,
    rows: merchants.reduce((n, e) => n + sum(e.categories) + sum(e.transfers), 0),
  };
}
