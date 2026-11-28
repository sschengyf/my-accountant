import { StatementFile, StatementParser } from 'js-bank-statement-core';

// A statement file's name and text, as read from an account directory.
export type StatementText = { name: string; text: string };

export type StatementsResult = { ok: true; files: StatementFile[] } | { ok: false; error: string };

// Parses every statement of an account, in the order given (sorted by file name). One unreadable
// file fails the account, so a gap in the statements is never silently treated as a day without
// transactions. Errors name a file by its position, not its name: ANZ and Kiwibank names start
// with the account number.
export function parseStatements(
  statements: StatementText[],
  parse: StatementParser,
): StatementsResult {
  if (statements.length === 0) return { ok: false, error: 'No CSV statements found.' };

  const files: StatementFile[] = [];
  for (const [index, { name, text }] of statements.entries()) {
    const parsed = parse(text);
    if (!parsed.ok) {
      const position = `Statement ${index + 1} of ${statements.length} (sorted by file name)`;
      return { ok: false, error: `${position}: ${parsed.error}` };
    }
    files.push({ name, transactions: parsed.transactions });
  }
  return { ok: true, files };
}
