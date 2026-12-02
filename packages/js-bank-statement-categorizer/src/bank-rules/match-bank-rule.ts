import { amountToCents, Transaction } from 'js-bank-statement-core';

// Rows the banks write themselves in a fixed format: interest and the tax withheld on it. The
// three banks' Tran Types do not overlap, so the bank is not needed. Checked on all labelled data
// on 2026-11-23: 256 rows hit, none of them another category or a transfer.
const INTEREST_TRAN_TYPES = ['Credit Interest Paid', 'INTEREST CREDIT', 'INT']; // ANZ, Kiwibank, ASB
const TAX_TRAN_TYPES = ['Withholding Tax', 'IRD WITHHOLDING TAX']; // ANZ, Kiwibank

export const INTEREST_CATEGORY = 'Interest';
export const WITHHOLDING_TAX_CATEGORY = 'Taxes';

// ASB writes the tax as a plain DEBIT, which other deductions use too, so the payee must say so.
const isAsbInterestTax = (transaction: Pick<Transaction, 'Tran Type' | 'Payee'>) =>
  transaction['Tran Type'] === 'DEBIT' &&
  /interest/i.test(transaction.Payee) &&
  /tax/i.test(transaction.Payee);

// The category of an interest or withholding tax row, or undefined. A row in the wrong direction
// does not match.
export function matchBankRule(
  transaction: Pick<Transaction, 'Tran Type' | 'Payee' | 'Amount'>,
): string | undefined {
  const cents = amountToCents(transaction.Amount) ?? 0;
  const tranType = transaction['Tran Type'];
  if (cents > 0 && INTEREST_TRAN_TYPES.includes(tranType)) return INTEREST_CATEGORY;
  if (cents < 0 && (TAX_TRAN_TYPES.includes(tranType) || isAsbInterestTax(transaction))) {
    return WITHHOLDING_TAX_CATEGORY;
  }
  return undefined;
}
