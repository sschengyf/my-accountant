import { labelledMerchantKey } from 'js-bank-statement-core';
import { isTransfer, Sample } from '../samples';
import { Counts, History, HISTORY_VERSION } from './history';

const increment = (counts: Counts, key: string): Counts => ({
  ...counts,
  [key]: (counts[key] ?? 0) + 1,
});

const sortedRecord = <T>(record: Record<string, T>, map: (value: T) => T = (v) => v) =>
  Object.fromEntries(
    Object.keys(record)
      .sort()
      .map((key) => [key, map(record[key])]),
  );

// Counts each sample's category or transfer account under its account and merchant key.
// Samples are labelled rows with categories already fully normalised. Rows whose merchant key
// is empty (for example a payee of digits only and no counterparty account) cannot be looked up
// and are skipped.
// Keys are sorted so the same input always writes the same file.
export function buildHistory(
  samples: Pick<Sample, 'Account' | 'Payee' | 'Counterparty Account' | 'Category' | 'Transfers'>[],
): History {
  const accounts: History['accounts'] = {};
  for (const sample of samples) {
    const key = labelledMerchantKey(sample);
    if (key === '') continue;
    const byKey = (accounts[sample.Account] ??= {});
    const entry = byKey[key] ?? { categories: {}, transfers: {} };
    byKey[key] = isTransfer(sample)
      ? { ...entry, transfers: increment(entry.transfers, sample.Transfers) }
      : { ...entry, categories: increment(entry.categories, sample.Category) };
  }
  return {
    version: HISTORY_VERSION,
    accounts: sortedRecord(accounts, (byKey) =>
      sortedRecord(byKey, (entry) => ({
        categories: sortedRecord(entry.categories),
        transfers: sortedRecord(entry.transfers),
      })),
    ),
  };
}
