import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { SPLIT_NAMES, SplitName } from './build-splits';
import { evalDir, modelDir, modellerDir, splitDir, trainFile } from './paths';

export const MODELLER_IMAGE = 'transaction-modeller';
// Keeps the downloaded sentence-embedding model between runs, outside data/.
export const MODELLER_CACHE_VOLUME = 'transaction-modeller-cache';

export type TrainResult = { split: SplitName; bank: string; ok: boolean };

// The modeller package is mounted read-only, so editing train.py needs no image rebuild.
// The container runs as jovyan (uid 1000). Docker Desktop maps file ownership; on a Linux host
// whose user is not uid 1000, data/eval must be writable by uid 1000.
export function dockerTrainArgs(evalRoot: string, split: SplitName, bank: string): string[] {
  const inContainer = (file: string) => path.posix.join('/eval', ...file.split(path.sep));
  return [
    'run',
    '--rm',
    '-v',
    `${modellerDir}:/app:ro`,
    '-v',
    `${evalRoot}:/eval`,
    '-v',
    `${MODELLER_CACHE_VOLUME}:/home/jovyan/.cache`,
    // Skip the notebook start script and its log lines.
    '--entrypoint',
    'python',
    MODELLER_IMAGE,
    '/app/train.py',
    bank,
    inContainer(trainFile(split, bank)),
    inContainer(modelDir(split, bank)),
  ];
}

export const dockerRunning = () => spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;

export const imageExists = () =>
  spawnSync('docker', ['image', 'inspect', MODELLER_IMAGE], { stdio: 'ignore' }).status === 0;

const banksIn = (dataDir: string, split: SplitName) =>
  fs.existsSync(splitDir(dataDir, split))
    ? fs
        .readdirSync(splitDir(dataDir, split), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];

export const splitBanks = (dataDir: string) =>
  SPLIT_NAMES.flatMap((split) => banksIn(dataDir, split).map((bank) => ({ split, bank })));

// Trains one model per split and bank in the modeller container. A failure (for example
// fewer than 2 categories) leaves that model missing; the others still train.
export function trainAll(dataDir: string): TrainResult[] {
  const root = evalDir(dataDir);
  return splitBanks(dataDir).map(({ split, bank }) => {
    fs.rmSync(path.join(root, modelDir(split, bank)), { recursive: true, force: true });
    console.log(`Training ${split}/${bank}...`);
    const run = spawnSync('docker', dockerTrainArgs(root, split, bank), { stdio: 'inherit' });
    return { split, bank, ok: run.status === 0 };
  });
}
