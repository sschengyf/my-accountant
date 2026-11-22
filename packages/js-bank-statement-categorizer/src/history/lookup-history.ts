import { merchantKey, Transaction } from 'js-bank-statement-core';
import { Counts, History } from './history';

export type HistoryMatch =
  | { kind: 'miss' }
  | { kind: 'category'; category: string; share: number; count: number }
  | { kind: 'transfer'; account: string; share: number; count: number }
  // Mostly transfers, but to different accounts.
  | { kind: 'transfer-mixed'; accounts: string[] }
  // Seen before, but no label reaches the threshold: suggests the most frequent category.
  | { kind: 'mixed'; category: string; share: number };

const sum = (counts: Counts) => Object.values(counts).reduce((a, b) => a + b, 0);

// Labels by count, most frequent first; ties in code-unit order.
const ranked = (counts: Counts) =>
  Object.entries(counts).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0));

// Looks the merchant up in the account's history. Shares are of all the merchant's rows, so a
// merchant recorded both as a transfer and as spending needs one label to reach `threshold`.
export function lookupHistory(
  history: Pick<History, 'accounts'>,
  account: string,
  transaction: Pick<Transaction, 'Payee' | 'counterpartyAccount'>,
  threshold: number,
): HistoryMatch {
  const key = merchantKey(transaction);
  const entry = key === '' ? undefined : history.accounts[account]?.[key];
  if (!entry) return { kind: 'miss' };

  const transfers = ranked(entry.transfers);
  const categories = ranked(entry.categories);
  const transferTotal = sum(entry.transfers);
  const total = transferTotal + sum(entry.categories);
  const share = (n: number) => n / total;

  if (transfers.length > 0 && share(transfers[0][1]) >= threshold) {
    return {
      kind: 'transfer',
      account: transfers[0][0],
      share: share(transfers[0][1]),
      count: total,
    };
  }
  if (categories.length > 0 && share(categories[0][1]) >= threshold) {
    const [category, n] = categories[0];
    return { kind: 'category', category, share: share(n), count: total };
  }
  if (share(transferTotal) >= threshold) {
    return { kind: 'transfer-mixed', accounts: transfers.map(([name]) => name) };
  }
  // Below the threshold there are categories: with transfers only, their share would be 1.
  const [category, n] = categories[0];
  return { kind: 'mixed', category, share: share(n) };
}
