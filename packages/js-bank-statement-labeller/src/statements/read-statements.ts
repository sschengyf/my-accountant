import fs from 'fs';
import path from 'path';
import { StatementParser } from 'js-bank-statement-core';
import { byCodeUnit, StatementFile } from './merge-by-day';

export type StatementsResult = { ok: true; files: StatementFile[] } | { ok: false; error: string };

// Reads every CSV statement in an account directory. One unreadable file fails the account,
// so a gap in the statements is never silently treated as a day without transactions.
// Errors name a file by its position, not its name: ANZ and Kiwibank names start with the
// account number.
export function readStatements(dir: string, parse: StatementParser): StatementsResult {
  const names = fs
    .readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.csv'))
    .sort(byCodeUnit);
  if (names.length === 0) return { ok: false, error: 'No CSV statements found.' };

  const files: StatementFile[] = [];
  for (const [index, name] of names.entries()) {
    const parsed = parse(fs.readFileSync(path.join(dir, name), 'utf-8'));
    if (!parsed.ok) {
      const position = `Statement ${index + 1} of ${names.length} (sorted by file name)`;
      return { ok: false, error: `${position}: ${parsed.error}` };
    }
    files.push({ name, transactions: parsed.transactions });
  }
  return { ok: true, files };
}
