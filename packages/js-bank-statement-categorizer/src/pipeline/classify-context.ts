import type { ClassifyContext } from '../classifiers';
import { merchantExamples } from '../history';
import { normalizeWith } from './check-category';
import type { LayerContext } from './layers';

export const EXAMPLES_PER_CATEGORY = 3;

// What the classifier is told about the account: its notes, the valid categories with their
// descriptions and the merchants it booked to each (history categories normalised; ones not in
// categories.json are left out, as are examples when history is skipped).
export function classifyContext(
  context: Pick<LayerContext, 'account' | 'history' | 'categories'>,
  notes: string | undefined,
): ClassifyContext {
  const { account, history, categories } = context;
  const known = new Set(categories?.categories.map((c) => c.name) ?? []);
  const raw = history ? merchantExamples(history, account, EXAMPLES_PER_CATEGORY) : {};
  // History categories under their normalised names; two raw names may become one.
  const normalised = Object.entries(raw)
    .map(([category, merchants]) => [normalizeWith(category, categories), merchants] as const)
    .filter(([name]) => known.has(name));
  const examples = Object.fromEntries(
    [...new Set(normalised.map(([name]) => name))].map((name) => [
      name,
      [
        ...new Set(normalised.flatMap(([other, merchants]) => (other === name ? merchants : []))),
      ].slice(0, EXAMPLES_PER_CATEGORY),
    ]),
  );
  return {
    account,
    ...(notes && { notes }),
    categories: (categories?.categories ?? []).map(({ name, description }) => ({
      name,
      ...(description && { description }),
    })),
    examples,
  };
}
