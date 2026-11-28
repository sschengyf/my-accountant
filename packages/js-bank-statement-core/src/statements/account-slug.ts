// The statement directory under data/raw/ of a MoneyWiz account: `ASB Functor Limited` → `asb-functor-limited`.
export function accountSlug(accountName: string): string {
  return accountName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
