import { Command } from 'commander';
import fs from 'fs';
import path from 'path';
import { labelAccount } from './label-account';
import { parseLedger } from './ledger';
import { formatSummary } from './output';
import { dataDirFrom, ledgerPath, rawDir, statementDir } from './paths';

function exitWithError(message: string): never {
  console.error(message);
  process.exit(1);
}

const listAccountDirs = (rawDir: string) =>
  fs
    .readdirSync(rawDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

const program = new Command();

program
  .name('label-bank-statement')
  .description(
    'Label bank statements in DATA_DIR/raw/<bank>-<account>/ with categories from DATA_DIR/raw/moneywiz.csv. Writes DATA_DIR/labelled/<bank>-<account>.csv.',
  )
  .version('2.0.0')
  .argument('[account-dirs...]', 'Account directories under raw/ (default: all)')
  .action((accountDirs: string[]) => {
    const dataDir = dataDirFrom(process.env.DATA_DIR);
    const ledgerFile = ledgerPath(dataDir);
    if (!fs.existsSync(ledgerFile)) {
      exitWithError(`File not found: ${ledgerFile}`);
    }
    const ledger = parseLedger(fs.readFileSync(ledgerFile, 'utf-8'));
    if (!ledger.ok) {
      exitWithError(ledger.error);
    }

    const dirs = accountDirs.length > 0 ? accountDirs : listAccountDirs(rawDir(dataDir));
    // One failing account is reported and the others still run.
    const failures = dirs.filter((dir) => {
      if (!fs.existsSync(statementDir(dataDir, dir))) {
        console.error(`${dir}: directory not found under raw/.`);
        return true;
      }
      try {
        const result = labelAccount(dir, ledger, dataDir);
        if (!result.ok) {
          console.error(`${dir}: ${result.error}`);
          return true;
        }
        console.log(formatSummary(dir, result.summary));
        return false;
      } catch (error) {
        // File system errors carry paths, which can contain account numbers; print the code only.
        const code = (error as NodeJS.ErrnoException).code ?? 'unknown';
        console.error(`${dir}: unexpected file error (${code}).`);
        return true;
      }
    });
    if (failures.length > 0) process.exit(1);
  });

program.parse();
