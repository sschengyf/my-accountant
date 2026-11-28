import { CategoriesConfig } from 'js-bank-statement-core';
import { historyPath, writeFileAtomic } from '../files';
import { BankFile, toSamples } from '../samples';
import { buildHistory } from './build-history';
import { History, historyStats } from './history';

export type HistoryResult = { ok: true; history: History } | { ok: false; error: string };
export type WriteHistoryResult = { ok: true; line: string } | { ok: false; error: string };

// The history of every labelled file. No I/O. A category missing from categories.json fails the
// whole history, and the error lists every unknown category.
export function historyFromLabelled(
  files: BankFile[],
  categories: Pick<CategoriesConfig, 'categories' | 'aliases'>,
): HistoryResult {
  const samples = toSamples(
    files.flatMap((file) => file.rows),
    categories,
  );
  if (!samples.ok) return samples;
  return { ok: true, history: buildHistory(samples.samples) };
}

// The content of history.json.
export const serializeHistory = (history: History) => JSON.stringify(history, null, 2) + '\n';

export function formatHistoryStats(history: History): string {
  const stats = historyStats(history);
  return `history.json: ${stats.accounts} accounts, ${stats.merchants} merchants, ${stats.rows} rows`;
}

// Builds data/history.json from every labelled file. On an error nothing is written, so the
// previous history stays in place.
export function writeHistory(
  dataDir: string,
  files: BankFile[],
  categories: Pick<CategoriesConfig, 'categories' | 'aliases'>,
): WriteHistoryResult {
  const result = historyFromLabelled(files, categories);
  if (!result.ok) return result;
  writeFileAtomic(historyPath(dataDir), serializeHistory(result.history));
  return { ok: true, line: formatHistoryStats(result.history) };
}
