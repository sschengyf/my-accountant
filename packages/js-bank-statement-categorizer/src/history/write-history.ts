import { CategoriesConfig } from 'js-bank-statement-core';
import { historyPath, writeFileAtomic } from '../files';
import { BankFile, toSamples } from '../samples';
import { buildHistory } from './build-history';
import { historyStats } from './history';

export type WriteHistoryResult = { ok: true; line: string } | { ok: false; error: string };

// Builds data/history.json from every labelled file. A category missing from categories.json
// fails the run before anything is written, so the previous history stays in place.
export function writeHistory(
  dataDir: string,
  files: BankFile[],
  categories: Pick<CategoriesConfig, 'categories' | 'aliases'>,
): WriteHistoryResult {
  // All files at once, so the error lists every unknown category.
  const samples = toSamples(
    files.flatMap((file) => file.rows),
    categories,
  );
  if (!samples.ok) return samples;
  const history = buildHistory(samples.samples);
  writeFileAtomic(historyPath(dataDir), JSON.stringify(history, null, 2) + '\n');
  const stats = historyStats(history);
  return {
    ok: true,
    line: `history.json: ${stats.accounts} accounts, ${stats.merchants} merchants, ${stats.rows} rows`,
  };
}
