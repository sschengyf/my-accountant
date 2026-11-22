import fs from 'fs';
import path from 'path';
import { Bank, CategoriesConfig, formatLabelled } from 'js-bank-statement-core';
import { modelsDir, writeFileAtomic } from '../files';
import { BankFile, toSamples } from '../samples';
import { evalDir, PRODUCTION_DIR, productionTrainFile } from './paths';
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

// Trains each bank's production model straight into the categorizer's models/. train.py writes
// only after training succeeds, so a failed bank keeps its previous model.
export const trainProduction = (dataDir: string, banks: Bank[]) =>
  banks.map((bank) => {
    console.log(`Training production model for ${bank}...`);
    return { bank, ok: runTraining(evalDir(dataDir), productionRun(bank, modelsDir)) };
  });
