import fs from 'fs';
import path from 'path';
import { Bank, CategoriesConfig, formatLabelled } from 'js-bank-statement-core';
import { modelsDir, writeFileAtomic } from '../files';
import { BankFile, toSamples } from '../samples';
import {
  evalDir,
  modelFileNames,
  PRODUCTION_DIR,
  productionModelDir,
  productionTrainFile,
} from './paths';
import { productionRun, runTraining } from './train';

export type ProductionData = { ok: true; banks: Bank[] } | { ok: false; error: string };

// Writes data/eval/production/<bank>/train.csv: every labelled row of the bank, categories fully
// normalised (train.py drops transfers, whose category is cleared). Earlier files are removed first.
export function writeProductionData(
  dataDir: string,
  files: BankFile[],
  categories: Pick<CategoriesConfig, 'categories' | 'aliases'>,
): ProductionData {
  const samples = toSamples(
    files.flatMap((file) => file.rows),
    categories,
  );
  if (!samples.ok) return samples;
  const root = evalDir(dataDir);
  fs.rmSync(path.join(root, PRODUCTION_DIR), { recursive: true, force: true });
  const banks = [...new Set(files.map((file) => file.bank))].sort();
  for (const bank of banks) {
    const accounts = new Set(
      files.filter((f) => f.bank === bank).flatMap((f) => f.rows.map((r) => r.Account)),
    );
    const rows = samples.samples.filter((sample) => accounts.has(sample.Account));
    writeFileAtomic(path.join(root, productionTrainFile(bank)), formatLabelled(rows));
  }
  return { ok: true, banks };
}

// Copies a trained bank's files into models/, each atomically, only when both exist. Training
// runs before this, so a crash during training never leaves models/ with half a pair.
export function installModel(trainedDir: string, targetDir: string, bank: string): boolean {
  const files = modelFileNames(bank);
  if (!files.every((name) => fs.existsSync(path.join(trainedDir, name)))) return false;
  const contents = files.map((name) => fs.readFileSync(path.join(trainedDir, name)));
  files.forEach((name, i) => writeFileAtomic(path.join(targetDir, name), contents[i]));
  return true;
}

// Trains each bank's production model under data/eval/production/<bank>/model/, then installs it
// into the categorizer's models/. A bank that fails keeps its previous model.
export const trainProduction = (dataDir: string, banks: Bank[]) =>
  banks.map((bank) => {
    console.log(`Training production model for ${bank}...`);
    const root = evalDir(dataDir);
    const ok =
      runTraining(root, productionRun(bank)) &&
      installModel(path.join(root, productionModelDir(bank)), modelsDir, bank);
    return { bank, ok };
  });
