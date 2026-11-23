import { Bank, isAccountNumber, isBank, normalizeAccountNumber } from 'js-bank-statement-core';
import { Parsed } from '../files';

// One MoneyWiz account. Accounts with a bank are the ones whose statements are uploaded;
// the others are only transfer counterparties.
export type Account = {
  moneyWizName: string;
  bank?: Bank;
  accountNumber?: string;
  notes?: string;
  identifiers: string[];
};

export type AccountsConfig = { accounts: Account[] };

export const MIN_IDENTIFIER_LENGTH = 4;

// How identifiers and the text they are found in are compared: case, spaces and dashes do not
// matter, so `12-3456- 1234567-00` in an ASB memo matches the identifier `12-3456-1234567-00`.
export const identifierText = (text: string) => text.toLowerCase().replace(/[\s-]/g, '');

const ACCOUNT_FIELDS = ['moneyWizName', 'bank', 'accountNumber', 'notes', 'identifiers'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isOptionalString = (value: unknown) => value === undefined || typeof value === 'string';

// Messages name the account and the field, never an identifier or account number.
function readAccount(entry: unknown, index: number): Account | string {
  const at = `accounts[${index}]`;
  if (!isRecord(entry)) return `${at} must be an object.`;
  const unknown = Object.keys(entry).filter((key) => !ACCOUNT_FIELDS.includes(key));
  if (unknown.length > 0) return `${at} has unknown fields: ${unknown.join(', ')}.`;
  if (typeof entry.moneyWizName !== 'string' || entry.moneyWizName.trim() === '') {
    return `${at} needs a non-empty "moneyWizName".`;
  }
  const name = entry.moneyWizName.trim();
  const named = `${at} ("${name}")`;
  if (entry.bank !== undefined && (typeof entry.bank !== 'string' || !isBank(entry.bank))) {
    return `${named}: "bank" must be asb, anz or kiwibank.`;
  }
  if (!isOptionalString(entry.accountNumber)) return `${named}: "accountNumber" must be a string.`;
  if (!isOptionalString(entry.notes)) return `${named}: "notes" must be a string.`;
  const identifiers = entry.identifiers ?? [];
  if (!Array.isArray(identifiers) || identifiers.some((id) => typeof id !== 'string')) {
    return `${named}: "identifiers" must be a list of strings.`;
  }
  const trimmed = (identifiers as string[]).map((id) => id.trim());
  const short = trimmed.findIndex((id) => identifierText(id).length < MIN_IDENTIFIER_LENGTH);
  if (short >= 0) {
    return `${named}: identifier ${short + 1} is shorter than ${MIN_IDENTIFIER_LENGTH} characters.`;
  }
  return {
    moneyWizName: name,
    ...(entry.bank !== undefined && { bank: entry.bank as Bank }),
    ...(entry.accountNumber !== undefined && {
      accountNumber: (entry.accountNumber as string).trim(),
    }),
    ...(entry.notes !== undefined && { notes: entry.notes as string }),
    identifiers: trimmed,
  };
}

// Pairs of accounts that share a key, such as an identifier.
function sharedKeys(accounts: Account[], keysOf: (account: Account) => string[]): string[] {
  const owners = new Map<string, Set<string>>();
  accounts.forEach((account) =>
    keysOf(account).forEach((key) => {
      owners.set(key, new Set([...(owners.get(key) ?? []), account.moneyWizName]));
    }),
  );
  const pairs = [...owners.values()]
    .filter((names) => names.size > 1)
    .map((names) => [...names].sort().join('" and "'));
  return [...new Set(pairs)].sort();
}

// Identifiers that are account numbers also clash when only their suffix is written differently,
// as the counterparty account is compared with them that way.
const identifierKeys = (account: Account) =>
  account.identifiers.flatMap((id) => [
    `text ${identifierText(id)}`,
    ...(isAccountNumber(id) ? [`number ${normalizeAccountNumber(id)}`] : []),
  ]);
const accountNumberKeys = (account: Account) =>
  account.accountNumber ? [normalizeAccountNumber(account.accountNumber)].filter(Boolean) : [];

// Validates parsed JSON from accounts.json.
export function parseAccountsConfig(json: unknown): Parsed<AccountsConfig> {
  if (!isRecord(json) || !Array.isArray(json.accounts)) {
    return { ok: false, error: 'Expected an object with an "accounts" array.' };
  }
  const extra = Object.keys(json).filter((key) => key !== 'accounts');
  if (extra.length > 0) return { ok: false, error: `Unknown fields: ${extra.join(', ')}.` };

  const read = json.accounts.map(readAccount);
  const readError = read.find((entry): entry is string => typeof entry === 'string');
  if (readError) return { ok: false, error: readError };
  const accounts = read as Account[];

  const names = accounts.map((account) => account.moneyWizName);
  const duplicateNames = [...new Set(names.filter((name, i) => names.indexOf(name) !== i))];
  if (duplicateNames.length > 0) {
    return { ok: false, error: `Duplicate accounts: ${duplicateNames.join(', ')}.` };
  }
  const shared = sharedKeys(accounts, identifierKeys);
  if (shared.length > 0) {
    return { ok: false, error: `Accounts share an identifier: "${shared.join('"; "')}".` };
  }
  const sharedNumbers = sharedKeys(accounts, accountNumberKeys);
  if (sharedNumbers.length > 0) {
    return {
      ok: false,
      error: `Accounts share an account number: "${sharedNumbers.join('"; "')}".`,
    };
  }
  return { ok: true, value: { accounts } };
}
