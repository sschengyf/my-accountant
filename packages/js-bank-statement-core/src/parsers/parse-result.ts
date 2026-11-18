import { amountToCents, Transaction } from '../transaction';

export type ParseResult = { ok: true; transactions: Transaction[] } | { ok: false; error: string };

export type StatementParser = (text: string) => ParseResult;

const DATE_PATTERN = /^\d{4}\/\d{2}\/\d{2}$/;

// Every parser ends here, so a Transaction always has a YYYY/MM/DD date and a readable amount.
// Errors name the data row number only, never its content.
export function validated(transactions: Transaction[]): ParseResult {
  const hasAmount = (tx: Transaction) => amountToCents(tx.Amount) !== undefined;
  const badIndex = transactions.findIndex((tx) => !DATE_PATTERN.test(tx.Date) || !hasAmount(tx));
  if (badIndex >= 0) {
    const tx = transactions[badIndex];
    const problem = DATE_PATTERN.test(tx.Date) ? 'unrecognised amount' : 'unrecognised date';
    return { ok: false, error: `Row ${badIndex + 1}: ${problem}.` };
  }
  return { ok: true, transactions };
}
