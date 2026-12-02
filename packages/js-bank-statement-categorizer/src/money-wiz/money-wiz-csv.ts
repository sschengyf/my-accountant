import { amountToCents, formatCsv, Transaction } from 'js-bank-statement-core';
import type { TransferDecision } from '../transfers';
import { reviewDescription } from './review-description';

export const MONEY_WIZ_COLUMNS = [
  'Account',
  'Transfers',
  'Description',
  'Payee',
  'Category',
  'Date',
  'Time',
  'Amount',
  'Currency',
] as const;

export type MoneyWizStatement = {
  account: string;
  transactions: Pick<Transaction, 'Date' | 'Payee' | 'Amount'>[];
  decisions: TransferDecision[];
};

type Column = (typeof MONEY_WIZ_COLUMNS)[number];

// `-12.34`, whatever the bank wrote (Kiwibank writes `- 12.34`).
function formatAmount(amount: string): string {
  const cents = amountToCents(amount);
  if (cents === undefined) return amount;
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

// The columns that depend on the result: a category, a transfer or a review row.
function resultColumns(
  decision: Extract<TransferDecision, { output: true }>,
  incoming: boolean,
): Pick<Record<Column, string>, 'Transfers' | 'Description' | 'Category'> {
  const { classification } = decision;
  switch (classification.kind) {
    case 'category':
      return { Transfers: '', Description: '', Category: classification.category };
    case 'transfer':
      return { Transfers: classification.account, Description: '', Category: '' };
    case 'review':
      return {
        Transfers: '',
        Description: reviewDescription(classification, incoming),
        Category: '',
      };
  }
}

// One MoneyWiz CSV for the whole batch: statements in upload order, rows in statement order.
// Incoming transfers that are left out (design decision 16) are not written. Dates are
// YYYY-MM-DD (design decision 17).
export function formatMoneyWizCsv(statements: MoneyWizStatement[]): string {
  const rows = statements.flatMap((statement) =>
    statement.transactions.flatMap((transaction, i) => {
      const decision = statement.decisions[i];
      if (!decision.output) return [];
      const incoming = (amountToCents(transaction.Amount) ?? 0) > 0;
      const row: Record<Column, string> = {
        Account: statement.account,
        ...resultColumns(decision, incoming),
        Payee: transaction.Payee,
        Date: transaction.Date.replace(/\//g, '-'),
        Time: '9:00 AM',
        Amount: formatAmount(transaction.Amount),
        Currency: 'NZD',
      };
      return [MONEY_WIZ_COLUMNS.map((column) => row[column])];
    }),
  );
  return formatCsv([[...MONEY_WIZ_COLUMNS], ...rows]);
}
