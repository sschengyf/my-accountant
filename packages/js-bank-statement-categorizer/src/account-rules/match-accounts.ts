import { isAccountNumber, normalizeAccountNumber, Transaction } from 'js-bank-statement-core';
import { Account, identifierText } from '../config';

type Accounts = Pick<Account, 'moneyWizName' | 'identifiers'>[];

const namesOf = (accounts: Accounts, matches: (id: string) => boolean) =>
  accounts
    .filter((account) => account.identifiers.some(matches))
    .map((account) => account.moneyWizName)
    .sort();

// Accounts this transaction is a transfer with, in code-unit order. The transaction's own
// account is skipped: an account never transfers to itself.
// 1. An identifier that is an account number (digits, spaces and dashes only) and the same
//    number as the counterparty account (Kiwibank), compared as normalizeAccountNumber, is an
//    exact match; when there is one, text matches are ignored.
// 2. Otherwise identifiers are looked for in the Payee and in the Memo, each field on its own,
//    compared as identifierText (case, spaces and dashes do not matter).
export function matchAccounts(
  transaction: Pick<Transaction, 'Payee' | 'Memo' | 'counterpartyAccount'>,
  ownAccount: string,
  accounts: Accounts,
): string[] {
  const others = accounts.filter((account) => account.moneyWizName !== ownAccount);
  const counterparty = normalizeAccountNumber(transaction.counterpartyAccount ?? '');
  if (counterparty !== '') {
    const byAccount = namesOf(
      others,
      (id) => isAccountNumber(id) && normalizeAccountNumber(id) === counterparty,
    );
    if (byAccount.length > 0) return byAccount;
  }
  const fields = [transaction.Payee, transaction.Memo ?? ''].map(identifierText);
  // An empty identifier would match everything; validation rejects it, and so does this.
  const inText = (id: string) =>
    identifierText(id) !== '' && fields.some((field) => field.includes(identifierText(id)));
  return namesOf(others, inText);
}
