import path from 'path';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

export const dataDirFrom = (dataDirEnv: string | undefined) =>
  dataDirEnv ? path.resolve(dataDirEnv) : path.join(REPO_ROOT, 'data');

export const configDirFrom = (configDirEnv: string | undefined) =>
  configDirEnv ? path.resolve(configDirEnv) : path.join(REPO_ROOT, 'config');

export const modellerDir = path.join(REPO_ROOT, 'packages', 'transaction-modeller');
export const modelsDir = path.resolve(__dirname, '..', '..', 'models');

export const categoriesPath = (configDir: string) => path.join(configDir, 'categories.json');
export const accountsPath = (configDir: string) => path.join(configDir, 'accounts.json');
export const labelledDir = (dataDir: string) => path.join(dataDir, 'labelled');
export const historyPath = (dataDir: string) => path.join(dataDir, 'history.json');
