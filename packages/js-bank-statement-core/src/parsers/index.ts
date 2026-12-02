import { parseAnz } from './anz';
import { parseAsb } from './asb';
import { parseKiwibank } from './kiwibank';
import { StatementParser } from './parse-result';

export type { ParseResult, StatementParser } from './parse-result';
export { statementAccountNumbers } from './statement-account';
export type { StatementAccountResult } from './statement-account';
export { parseAsb, parseAnz, parseKiwibank };

export const STATEMENT_PARSERS = {
  asb: parseAsb,
  anz: parseAnz,
  kiwibank: parseKiwibank,
} satisfies Record<string, StatementParser>;

export type Bank = keyof typeof STATEMENT_PARSERS;

export function isBank(name: string): name is Bank {
  return Object.prototype.hasOwnProperty.call(STATEMENT_PARSERS, name);
}
