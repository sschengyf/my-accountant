import path from 'path';
import { SplitName } from './build-splits';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

export const dataDirFrom = (dataDirEnv: string | undefined) =>
  dataDirEnv ? path.resolve(dataDirEnv) : path.join(REPO_ROOT, 'data');

export const configDirFrom = (configDirEnv: string | undefined) =>
  configDirEnv ? path.resolve(configDirEnv) : path.join(REPO_ROOT, 'config');

export const modellerDir = path.join(REPO_ROOT, 'packages', 'transaction-modeller');

export const labelledDir = (dataDir: string) => path.join(dataDir, 'labelled');
export const categoriesPath = (configDir: string) => path.join(configDir, 'categories.json');

export const evalDir = (dataDir: string) => path.join(dataDir, 'eval');
export const splitInfoPath = (dataDir: string) => path.join(evalDir(dataDir), 'splits.json');
export const reportPath = (dataDir: string) => path.join(evalDir(dataDir), 'report.json');
export const splitDir = (dataDir: string, split: SplitName) => path.join(evalDir(dataDir), split);

// Relative to the eval directory, so the same path works inside the training container.
export const bankDir = (split: SplitName, bank: string) => path.join(split, bank);
export const trainFile = (split: SplitName, bank: string) =>
  path.join(bankDir(split, bank), 'train.csv');
export const testFile = (split: SplitName, bank: string) =>
  path.join(bankDir(split, bank), 'test.csv');
export const modelDir = (split: SplitName, bank: string) =>
  path.join(bankDir(split, bank), 'model');
export const modelFile = (split: SplitName, bank: string) =>
  path.join(modelDir(split, bank), `${bank}_transaction_classifier.onnx`);
