// MoneyWiz exports `►` between levels but imports `>`; both are written as ` > `.
export function formatCategory(category: string): string {
  return category
    .split(/[►>]/)
    .map((level) => level.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' > ');
}

// Aliases map old labels to current ones. Keys and values are compared in formatted form,
// and an alias is applied once (no chains).
export function normalizeCategory(category: string, aliases: Record<string, string>): string {
  const formatted = formatCategory(category);
  const target = Object.entries(aliases).find(([from]) => formatCategory(from) === formatted)?.[1];
  return target === undefined ? formatted : formatCategory(target);
}
