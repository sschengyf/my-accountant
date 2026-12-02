import { accountDigits, Transaction } from '../transaction';
import { payeeKey } from './payee-key';

// The key used to look up and group merchants: the payee key, then the counterparty account's
// digits when the bank gives one (Kiwibank), because one payee name can cover mortgage payments
// and transfers between accounts. Payee keys hold no digits, so the two parts never run together.
export function merchantKey(
  transaction: Pick<Transaction, 'Payee' | 'counterpartyAccount'>,
): string {
  return [payeeKey(transaction.Payee), accountDigits(transaction.counterpartyAccount ?? '')]
    .filter((part) => part !== '')
    .join(' ');
}
