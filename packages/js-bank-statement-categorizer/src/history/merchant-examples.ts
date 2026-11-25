import { History } from './history';

// The payee part of a merchant key: Kiwibank keys end with the counterparty's digits, and payee
// keys hold no digits.
const payeePart = (key: string) => key.replace(/\s*\d+$/, '');

// Per category, the merchants an account booked to it most often (at most `perCategory`, by row
// count, then by name), as payee keys without counterparty digits. For examples in an LLM prompt.
export function merchantExamples(
  history: Pick<History, 'accounts'>,
  account: string,
  perCategory: number,
): Record<string, string[]> {
  const byCategory = new Map<string, Map<string, number>>();
  for (const [key, entry] of Object.entries(history.accounts[account] ?? {})) {
    const payee = payeePart(key);
    if (payee === '') continue;
    for (const [category, count] of Object.entries(entry.categories)) {
      const merchants = byCategory.get(category) ?? new Map<string, number>();
      merchants.set(payee, (merchants.get(payee) ?? 0) + count);
      byCategory.set(category, merchants);
    }
  }
  return Object.fromEntries(
    [...byCategory].map(([category, merchants]) => [
      category,
      [...merchants]
        .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0))
        .slice(0, perCategory)
        .map(([payee]) => payee),
    ]),
  );
}
