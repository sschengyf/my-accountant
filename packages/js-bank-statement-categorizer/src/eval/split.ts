import fs from 'fs';
import path from 'path';
import {
  formatLabelled,
  isBank,
  parseCategoriesConfig,
  parseLabelled,
} from 'js-bank-statement-core';
import { BankFile, buildSplits, SPLIT_NAMES } from './build-splits';
import {
  categoriesPath,
  evalDir,
  labelledDir,
  splitDir,
  splitInfoPath,
  testFile,
  trainFile,
} from './paths';
import { writeFileAtomic } from './write-file-atomic';

export type StepResult = { ok: true; lines: string[] } | { ok: false; error: string };

export function readCategories(configDir: string) {
  const file = categoriesPath(configDir);
  if (!fs.existsSync(file)) {
    return {
      ok: false as const,
      error: 'config/categories.json not found. Create it with the labeller: suggest-categories.',
    };
  }
  try {
    return parseCategoriesConfig(JSON.parse(fs.readFileSync(file, 'utf-8')));
  } catch {
    return { ok: false as const, error: 'config/categories.json is not valid JSON.' };
  }
}

// Reads data/labelled/<bank>-<account>.csv. Labelled file names are account slugs, which
// hold no account numbers, so they may appear in messages.
function readLabelledFiles(
  dataDir: string,
): { ok: true; files: BankFile[] } | { ok: false; error: string } {
  const dir = labelledDir(dataDir);
  if (!fs.existsSync(dir))
    return { ok: false, error: 'data/labelled not found. Run the labeller first.' };
  const names = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.csv'))
    .sort();
  const files: BankFile[] = [];
  for (const name of names) {
    const bank = name.split('-')[0];
    if (!isBank(bank)) continue;
    const parsed = parseLabelled(fs.readFileSync(path.join(dir, name), 'utf-8'));
    if (!parsed.ok) return { ok: false, error: `labelled/${name}: ${parsed.error}` };
    files.push({ bank, rows: parsed.rows });
  }
  if (files.length === 0) return { ok: false, error: 'No labelled files found.' };
  return { ok: true, files };
}

// Writes data/eval/<split>/<bank>/{train,test}.csv and data/eval/splits.json.
// Earlier splits (and their models) are removed first, so nothing stale is evaluated.
export function writeSplits(dataDir: string, configDir: string): StepResult {
  const config = readCategories(configDir);
  if (!config.ok) return config;
  const labelled = readLabelledFiles(dataDir);
  if (!labelled.ok) return labelled;
  const result = buildSplits(labelled.files, config.config);
  if (!result.ok) return result;

  SPLIT_NAMES.forEach((split) =>
    fs.rmSync(splitDir(dataDir, split), { recursive: true, force: true }),
  );
  const root = evalDir(dataDir);
  for (const { split, bank, train, test } of result.splits) {
    writeFileAtomic(path.join(root, trainFile(split, bank)), formatLabelled(train));
    writeFileAtomic(path.join(root, testFile(split, bank)), formatLabelled(test));
  }
  writeFileAtomic(splitInfoPath(dataDir), JSON.stringify(result.info, null, 2) + '\n');
  return {
    ok: true,
    lines: [
      `Time cutoff ${result.info.cutoff}; ${result.info.testMerchants} of ${result.info.merchants} merchants held out`,
      ...result.splits.map(
        ({ split, bank, train, test }) =>
          `${split}/${bank}: train ${train.length}, test ${test.length}`,
      ),
    ],
  };
}
