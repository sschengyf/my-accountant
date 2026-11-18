import { formatCategory } from './normalize-category';

// Shape of config/categories.json. Names and aliases are stored in formatted form.
export type CategoryDefinition = { name: string; description?: string };

export type CategoriesConfig = {
  categories: CategoryDefinition[];
  aliases: Record<string, string>;
};

export type CategoriesConfigResult =
  | { ok: true; config: CategoriesConfig }
  | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const duplicates = (values: string[]): string[] => [
  ...new Set(values.filter((value, i) => values.indexOf(value) !== i)),
];

const fail = (error: string): CategoriesConfigResult => ({ ok: false, error });

function readCategory(entry: unknown, index: number): CategoryDefinition | string {
  if (!isRecord(entry) || typeof entry.name !== 'string' || formatCategory(entry.name) === '') {
    return `categories[${index}] needs a non-empty "name".`;
  }
  if (entry.description !== undefined && typeof entry.description !== 'string') {
    return `categories[${index}].description must be a string.`;
  }
  const name = formatCategory(entry.name);
  return entry.description === undefined ? { name } : { name, description: entry.description };
}

// Validates parsed JSON from categories.json.
export function parseCategoriesConfig(json: unknown): CategoriesConfigResult {
  if (!isRecord(json) || !Array.isArray(json.categories)) {
    return fail('Expected an object with a "categories" array.');
  }
  if (json.aliases !== undefined && !isRecord(json.aliases)) {
    return fail('"aliases" must be an object.');
  }

  const read = json.categories.map(readCategory);
  const readError = read.find((entry): entry is string => typeof entry === 'string');
  if (readError) return fail(readError);
  const categories = read as CategoryDefinition[];
  if (categories.length === 0) return fail('"categories" is empty.');

  const names = categories.map((category) => category.name);
  const duplicateNames = duplicates(names);
  if (duplicateNames.length > 0) return fail(`Duplicate categories: ${duplicateNames.join(', ')}.`);

  const aliasEntries = Object.entries(json.aliases ?? {});
  const badAlias = aliasEntries.find(([, target]) => typeof target !== 'string');
  if (badAlias) return fail(`Alias "${badAlias[0]}" must map to a string.`);

  const aliases = Object.fromEntries(
    aliasEntries.map(([from, target]) => [formatCategory(from), formatCategory(target as string)]),
  );
  const duplicateAliases = duplicates(aliasEntries.map(([from]) => formatCategory(from)));
  if (duplicateAliases.length > 0)
    return fail(`Duplicate aliases: ${duplicateAliases.join(', ')}.`);

  const shadowing = Object.keys(aliases).filter((from) => names.includes(from));
  if (shadowing.length > 0)
    return fail(`Aliases that are also categories: ${shadowing.join(', ')}.`);

  const unknownTargets = Object.values(aliases).filter((target) => !names.includes(target));
  if (unknownTargets.length > 0) {
    return fail(`Aliases point to unknown categories: ${[...new Set(unknownTargets)].join(', ')}.`);
  }

  return { ok: true, config: { categories, aliases } };
}
