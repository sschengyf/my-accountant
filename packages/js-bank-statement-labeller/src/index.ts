import { Command } from 'commander';
import fs from 'fs';
import { isBank, STATEMENT_PARSERS } from 'js-bank-statement-core';
import { dataDirFrom, defaultOutputPath, resolveDataPath } from './paths';
import { labelBankStatement } from './utils';

function exitWithError(message: string): never {
  console.error(message);
  process.exit(1);
}

const program = new Command();

program
  .name('label-bank-statement')
  .description(
    'Label bank statements using existing ledger data. Relative paths are resolved against DATA_DIR (default: <repo>/data).',
  )
  .version('1.0.0')
  .argument('<bank>', 'Bank name: ASB, ANZ or KIWIBANK')
  .argument('<bank-statement>', 'Path to bank statement CSV file')
  .argument('<ledger>', 'Path to ledger CSV file')
  .option(
    '-o, --output <path>',
    'Output file path (default: labelled/<account dir>.csv when the statement is in raw/<bank>-<account>/)',
  )
  .action((bankName: string, bankStatementPath: string, ledgerPath: string, options) => {
    const bank = bankName.toLowerCase();
    if (!isBank(bank)) {
      exitWithError(`Unsupported bank: ${bankName}`);
    }

    const dataDir = dataDirFrom(process.env.DATA_DIR);
    const resolvedBankStatement = resolveDataPath(bankStatementPath, dataDir);
    const resolvedLedger = resolveDataPath(ledgerPath, dataDir);
    const resolvedOutput = options.output
      ? resolveDataPath(options.output, dataDir)
      : defaultOutputPath(resolvedBankStatement, bank, dataDir);
    if (!resolvedOutput) {
      exitWithError('Statement is not in raw/<bank>-<account>/; pass --output.');
    }

    const missing = [resolvedBankStatement, resolvedLedger].filter((p) => !fs.existsSync(p));
    if (missing.length > 0) {
      exitWithError(`File not found: ${missing.join(', ')}`);
    }

    const result = labelBankStatement({
      bankStatementPath: resolvedBankStatement,
      ledgerPath: resolvedLedger,
      outputPath: resolvedOutput,
      parseStatement: STATEMENT_PARSERS[bank],
    });
    if (!result.ok) {
      exitWithError(result.error);
    }
  });

program.parse();
