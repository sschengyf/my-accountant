import { CategoriesConfig, LabelledRow, normalizeCategory } from 'js-bank-statement-core';

// A labelled row with a label: a category (fully normalised) or a transfer account.
export type Sample = LabelledRow;

export type SamplesResult = { ok: true; samples: Sample[] } | { ok: false; error: string };

export const isTransfer = (sample: Pick<Sample, 'Transfers'>) => sample.Transfers !== '';

// Unmatched and ambiguous rows have no label and are left out. A transfer's category is cleared,
// so training (which keeps rows with a category) never learns from a transfer. A category missing from
// categories.json fails the whole split, listing every such category.
export function toSamples(
  rows: LabelledRow[],
  config: Pick<CategoriesConfig, 'categories' | 'aliases'>,
): SamplesResult {
  const samples = rows
    .filter((row) => row.Category !== '' || isTransfer(row))
    .map((row) =>
      isTransfer(row)
        ? { ...row, Category: '' }
        : { ...row, Category: normalizeCategory(row.Category, config.aliases) },
    );
  const known = new Set(config.categories.map((category) => category.name));
  const unknown = [
    ...new Set(
      samples.filter((s) => !isTransfer(s) && !known.has(s.Category)).map((s) => s.Category),
    ),
  ].sort();
  if (unknown.length > 0) {
    return { ok: false, error: `Categories not in categories.json: ${unknown.join(', ')}.` };
  }
  return { ok: true, samples };
}
