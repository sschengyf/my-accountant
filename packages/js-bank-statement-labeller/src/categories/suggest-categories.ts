import { CategoriesConfig } from 'js-bank-statement-core';
import { LedgerRow } from '../ledger';

export type CategorySuggestion = { config: CategoriesConfig; counts: Record<string, number> };

// Categories decided by the user that the ledger does not contain yet.
const ADDED_CATEGORIES = ['Interest'];

// A first categories.json from the ledger: every category used outside transfers, sorted,
// plus the added ones. Aliases are left for the user to decide.
export function suggestCategories(
  ledger: Pick<LedgerRow, 'category' | 'transfers'>[],
): CategorySuggestion {
  const counts: Record<string, number> = {};
  for (const row of ledger) {
    if (row.transfers || !row.category) continue;
    counts[row.category] = (counts[row.category] ?? 0) + 1;
  }
  const names = [...new Set([...Object.keys(counts), ...ADDED_CATEGORIES])].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  return { config: { categories: names.map((name) => ({ name })), aliases: {} }, counts };
}
