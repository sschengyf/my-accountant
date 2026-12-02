// The key used to look up and group merchants: lower case, no digits or `*#`, single spaces.
export function payeeKey(payee: string): string {
  return payee
    .toLowerCase()
    .replace(/[\d*#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
