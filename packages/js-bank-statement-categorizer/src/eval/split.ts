import fs from 'fs';
import path from 'path';
import { formatLabelled } from 'js-bank-statement-core';
import { loadCategories, requireLoaded } from '../config';
import { writeFileAtomic } from '../files';
import { readLabelledFiles } from '../samples';
import { buildSplits, SPLIT_NAMES } from './build-splits';
import { evalDir, splitDir, splitInfoPath, testFile, trainFile } from './paths';

export type StepResult = { ok: true; lines: string[] } | { ok: false; error: string };

export const readCategories = (configDir: string) =>
  requireLoaded(
    loadCategories(configDir),
    'config/categories.json',
    'Create it with the labeller: suggest-categories.',
  );

// Writes data/eval/<split>/<bank>/{train,test}.csv and data/eval/splits.json.
// Earlier splits (and their models) are removed first, so nothing stale is evaluated.
export function writeSplits(dataDir: string, configDir: string): StepResult {
  const config = readCategories(configDir);
  if (!config.ok) return config;
  const labelled = readLabelledFiles(dataDir);
  if (!labelled.ok) return labelled;
  const result = buildSplits(labelled.files, config.value);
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
