import path from 'path';

const REPO_DATA_DIR = path.resolve(__dirname, '..', '..', '..', 'data');

export function dataDirFrom(dataDirEnv: string | undefined): string {
  return dataDirEnv ? path.resolve(dataDirEnv) : REPO_DATA_DIR;
}

// Relative paths are relative to the data directory; absolute paths are used as given.
export function resolveDataPath(filePath: string, dataDir: string): string {
  return path.resolve(dataDir, filePath);
}

// Statements live in raw/<bank>-<account-slug>/; the labelled file is named after that directory.
export function defaultOutputPath(
  statementPath: string,
  bank: string,
  dataDir: string,
): string | undefined {
  const accountDir = path.basename(path.dirname(statementPath));
  return accountDir.startsWith(`${bank}-`)
    ? path.join(dataDir, 'labelled', `${accountDir}.csv`)
    : undefined;
}
