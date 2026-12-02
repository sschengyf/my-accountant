import path from 'path';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

export function dataDirFrom(dataDirEnv: string | undefined): string {
  return dataDirEnv ? path.resolve(dataDirEnv) : path.join(REPO_ROOT, 'data');
}

export function configDirFrom(configDirEnv: string | undefined): string {
  return configDirEnv ? path.resolve(configDirEnv) : path.join(REPO_ROOT, 'config');
}

export const rawDir = (dataDir: string) => path.join(dataDir, 'raw');

export const ledgerPath = (dataDir: string) => path.join(rawDir(dataDir), 'moneywiz.csv');

export const statementDir = (dataDir: string, accountDir: string) =>
  path.join(rawDir(dataDir), accountDir);

export const labelledPath = (dataDir: string, accountDir: string) =>
  path.join(dataDir, 'labelled', `${accountDir}.csv`);
