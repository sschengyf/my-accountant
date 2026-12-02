import { Bank, normalizeAccountNumber, statementAccountNumbers } from 'js-bank-statement-core';
import { Account } from '../config';

export type IdentifiedStatement =
  | { ok: true; account: string; bank: Bank }
  | { ok: false; error: string };

type UploadedAccount = Pick<Account, 'moneyWizName' | 'bank' | 'accountNumber'>;

// Which uploaded account a statement belongs to (design decision 15): every account number the
// statement names, compared with the accounts' accountNumber as normalizeAccountNumber. Exactly one
// account must match; its bank decides the parser. Errors never quote the account number.
export function identifyStatement(
  text: string,
  fileName: string,
  accounts: UploadedAccount[],
): IdentifiedStatement {
  const found = statementAccountNumbers(text, fileName);
  if (!found.ok) return found;
  const numbers = new Set(found.accountNumbers.map(normalizeAccountNumber));
  numbers.delete('');
  const matches = accounts.filter(
    (account) =>
      account.bank !== undefined &&
      account.accountNumber !== undefined &&
      numbers.has(normalizeAccountNumber(account.accountNumber)),
  );
  if (matches.length === 1) {
    return { ok: true, account: matches[0].moneyWizName, bank: matches[0].bank! };
  }
  if (matches.length > 1) {
    const names = matches.map((account) => account.moneyWizName).sort();
    return { ok: false, error: `The statement names more than one account: ${names.join(', ')}.` };
  }
  return {
    ok: false,
    error:
      numbers.size === 0
        ? 'No account number found. For ANZ, upload the file with the name the bank gave it.'
        : 'No uploaded account in accounts.json has this account number.',
  };
}
