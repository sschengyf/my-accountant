import { CategoriesConfig, formatCategory, normalizeCategory } from 'js-bank-statement-core';
import { CategorySource, Classification, review } from './classification';

export type CategoryCheck = { ok: true; category: string } | { ok: false; review: Classification };

// Full normalisation when categories.json is available, formatting only otherwise.
export const normalizeWith = (
  raw: string,
  categories: Pick<CategoriesConfig, 'aliases'> | undefined,
) => (categories ? normalizeCategory(raw, categories.aliases) : formatCategory(raw));

// Fully normalises a category from a layer and checks it against categories.json.
export function checkCategory(
  raw: string,
  categories: Pick<CategoriesConfig, 'categories' | 'aliases'> | undefined,
  from: CategorySource,
  share: number | undefined,
): CategoryCheck {
  const category = normalizeWith(raw, categories);
  const suggestion = {
    kind: 'category' as const,
    category,
    ...(share !== undefined && { share }),
    from,
  };
  if (!categories) {
    return {
      ok: false,
      review: review('no-categories', suggestion),
    };
  }
  if (!categories.categories.some((known) => known.name === category)) {
    return {
      ok: false,
      review: review('invalid-category', suggestion),
    };
  }
  return { ok: true, category };
}
