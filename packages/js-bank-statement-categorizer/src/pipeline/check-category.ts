import { CategoriesConfig, formatCategory, normalizeCategory } from 'js-bank-statement-core';
import { Classification, review } from './classification';

export type CategoryCheck = { ok: true; category: string } | { ok: false; review: Classification };

// Full normalisation when categories.json is available, formatting only otherwise.
export const normalizeWith = (
  raw: string,
  categories: Pick<CategoriesConfig, 'aliases'> | undefined,
) => (categories ? normalizeCategory(raw, categories.aliases) : formatCategory(raw));

// Fully normalises a category from history or a classifier and checks it against categories.json.
export function checkCategory(
  raw: string,
  categories: Pick<CategoriesConfig, 'categories' | 'aliases'> | undefined,
  from: 'history' | 'onnx',
  share: number,
): CategoryCheck {
  const category = normalizeWith(raw, categories);
  if (!categories) {
    return {
      ok: false,
      review: review('no-categories', { kind: 'category', category, share, from }),
    };
  }
  if (!categories.categories.some((known) => known.name === category)) {
    return {
      ok: false,
      review: review('invalid-category', { kind: 'category', category, share, from }),
    };
  }
  return { ok: true, category };
}
