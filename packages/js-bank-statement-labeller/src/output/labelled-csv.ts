import { LabelledRow, Transaction } from 'js-bank-statement-core';
import { Match } from '../matching';

// One row per statement transaction; Category and Transfers stay empty unless matched.
export function labelledRows(
  transactions: Transaction[],
  matches: Match[],
  account: string,
): LabelledRow[] {
  return transactions.map((tx, i) => {
    const match = matches[i];
    const label = 'label' in match ? match.label : { category: '', transfers: '' };
    return {
      Date: tx.Date,
      Amount: tx.Amount,
      Payee: tx.Payee,
      Memo: tx.Memo,
      'Tran Type': tx['Tran Type'],
      Account: account,
      Category: label.category,
      Transfers: label.transfers,
      'Counterparty Account': tx.counterpartyAccount ?? '',
    };
  });
}
