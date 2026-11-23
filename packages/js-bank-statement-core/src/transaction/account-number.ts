// Account numbers compared by their digits only, so `00-0000-0000000-00` and `000000000000000` match.
export const accountDigits = (accountNumber: string) => accountNumber.replace(/\D/g, '');

// Text that is a whole account number: digits, spaces and dashes only.
export const isAccountNumber = (text: string) => /^[\d\s-]+$/.test(text) && /\d/.test(text);

const dropLeadingZero = (part: string, longLength: number) =>
  part.length === longLength && part.startsWith('0') ? part.slice(1) : part;

// A whole account number for comparing. NZ numbers are bank 2 + branch 4 + account 7 + suffix 2
// or 3 digits, and banks write the account as 7 or 8 digits and the suffix as `01` or `001`.
// Written in 4 parts, a leading 0 is dropped from an 8-digit account and a 3-digit suffix;
// written as digits only, from a 3-digit suffix of a 16-digit number. Only for strings that are
// a whole account number, never free text.
export function normalizeAccountNumber(accountNumber: string): string {
  const parts = accountNumber.trim().split(/[\s-]+/);
  if (parts.length === 4 && parts.every((part) => /^\d+$/.test(part))) {
    const [bank, branch, account, suffix] = parts;
    return bank + branch + dropLeadingZero(account, 8) + dropLeadingZero(suffix, 3);
  }
  const digits = accountDigits(accountNumber);
  return digits.length === 16 && digits[13] === '0'
    ? digits.slice(0, 13) + digits.slice(14)
    : digits;
}
