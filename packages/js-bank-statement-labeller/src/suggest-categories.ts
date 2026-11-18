import fs from 'fs';
import path from 'path';
import { parseCategoriesConfig } from 'js-bank-statement-core';
import { suggestCategories } from './categories';
import { parseLedger } from './ledger';
import { writeFileAtomic } from './output';
import { configDirFrom, dataDirFrom, ledgerPath } from './paths';

function exitWithError(message: string): never {
  console.error(message);
  process.exit(1);
}

// Writes a first CONFIG_DIR/categories.json from DATA_DIR/raw/moneywiz.csv.
// Never overwrites: once it exists, the file is the user's to edit.
const outputPath = path.join(configDirFrom(process.env.CONFIG_DIR), 'categories.json');
if (fs.existsSync(outputPath)) {
  exitWithError(`${outputPath} already exists; edit it by hand or delete it first.`);
}

const ledgerFile = ledgerPath(dataDirFrom(process.env.DATA_DIR));
if (!fs.existsSync(ledgerFile)) {
  exitWithError(`File not found: ${ledgerFile}`);
}
const ledger = parseLedger(fs.readFileSync(ledgerFile, 'utf-8'));
if (!ledger.ok) {
  exitWithError(ledger.error);
}

const { config, counts } = suggestCategories(ledger.rows);
const validated = parseCategoriesConfig(config);
if (!validated.ok) {
  exitWithError(`Generated config is invalid: ${validated.error}`);
}

writeFileAtomic(outputPath, JSON.stringify(validated.config, null, 2) + '\n');
console.log(`Wrote ${config.categories.length} categories to ${outputPath}`);
for (const { name } of config.categories) {
  console.log(`  ${String(counts[name] ?? 0).padStart(5)}  ${name}`);
}
