import fs from 'fs';
import path from 'path';
import { byCodeUnit } from 'js-bank-statement-core';
import type { StatementText } from '../statements';
import { labelledPath, rawDir, statementDir } from './paths';
import { writeFileAtomic } from './write-file-atomic';

// The account directories under raw/, sorted.
export const listAccountDirs = (dataDir: string): string[] =>
  fs
    .readdirSync(rawDir(dataDir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort(byCodeUnit);

// Every CSV statement in raw/<accountDir>/, sorted by file name.
export const readAccountStatements = (dataDir: string, accountDir: string): StatementText[] => {
  const dir = statementDir(dataDir, accountDir);
  return fs
    .readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.csv'))
    .sort(byCodeUnit)
    .map((name) => ({ name, text: fs.readFileSync(path.join(dir, name), 'utf-8') }));
};

export const writeLabelled = (dataDir: string, accountDir: string, csv: string): void =>
  writeFileAtomic(labelledPath(dataDir, accountDir), csv);
