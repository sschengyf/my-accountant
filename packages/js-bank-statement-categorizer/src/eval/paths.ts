import path from 'path';
import { onnxModelName } from '../files';
import { SplitName } from './build-splits';

export const evalDir = (dataDir: string) => path.join(dataDir, 'eval');
export const splitInfoPath = (dataDir: string) => path.join(evalDir(dataDir), 'splits.json');
export const reportPath = (dataDir: string) => path.join(evalDir(dataDir), 'report.json');
export const splitDir = (dataDir: string, split: SplitName) => path.join(evalDir(dataDir), split);

// Training data for the production models (train-production).
export const PRODUCTION_DIR = 'production';
export const productionTrainFile = (bank: string) => path.join(PRODUCTION_DIR, bank, 'train.csv');
export const productionModelDir = (bank: string) => path.join(PRODUCTION_DIR, bank, 'model');

// The files train.py writes for a bank, which categorizing reads from models/.
export const modelFileNames = (bank: string) => [
  onnxModelName(bank),
  `${bank}_transaction_categories.json`,
];

// Relative to the eval directory, so the same path works inside the training container.
export const bankDir = (split: SplitName, bank: string) => path.join(split, bank);
export const trainFile = (split: SplitName, bank: string) =>
  path.join(bankDir(split, bank), 'train.csv');
export const testFile = (split: SplitName, bank: string) =>
  path.join(bankDir(split, bank), 'test.csv');
export const modelDir = (split: SplitName, bank: string) =>
  path.join(bankDir(split, bank), 'model');
export const modelFile = (split: SplitName, bank: string) =>
  path.join(modelDir(split, bank), onnxModelName(bank));
