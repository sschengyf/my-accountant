import { labelledMerchantKey } from 'js-bank-statement-core';
import { isTransfer, Sample } from '../samples';
import { Counts, History, HISTORY_VERSION } from './history';

type Tally = Map<string, number>;
type Entry = { categories: Tally; transfers: Tally };

const increment = (tally: Tally, key: string) => tally.set(key, (tally.get(key) ?? 0) + 1);

// Maps, not objects, while counting: a merchant key such as `__proto__` or `constructor` is then
// an ordinary key. Object.fromEntries makes own properties, so the file keeps them as written.
const sortedRecord = <T, U>(map: Map<string, T>, convert: (value: T) => U) =>
  Object.fromEntries(
    [...map.keys()].sort().map((key) => [key, convert(map.get(key) as T)]),
  ) as Record<string, U>;

const counts = (tally: Tally): Counts => sortedRecord(tally, (n) => n);

// Counts each sample's category or transfer account under its account and merchant key.
// Samples are labelled rows with categories already fully normalised. Rows whose merchant key
// is empty (for example a payee of digits only and no counterparty account) cannot be looked up
// and are skipped.
// Keys are sorted so the same input always writes the same file.
export function buildHistory(
  samples: Pick<Sample, 'Account' | 'Payee' | 'Counterparty Account' | 'Category' | 'Transfers'>[],
): History {
  const accounts = new Map<string, Map<string, Entry>>();
  for (const sample of samples) {
    const key = labelledMerchantKey(sample);
    if (key === '') continue;
    const byKey = accounts.get(sample.Account) ?? new Map<string, Entry>();
    accounts.set(sample.Account, byKey);
    const entry = byKey.get(key) ?? { categories: new Map(), transfers: new Map() };
    byKey.set(key, entry);
    if (isTransfer(sample)) increment(entry.transfers, sample.Transfers);
    else increment(entry.categories, sample.Category);
  }
  return {
    version: HISTORY_VERSION,
    accounts: sortedRecord(accounts, (byKey) =>
      sortedRecord(byKey, (entry) => ({
        categories: counts(entry.categories),
        transfers: counts(entry.transfers),
      })),
    ),
  };
}
