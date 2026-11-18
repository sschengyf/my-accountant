const AMOUNT_PATTERN = /^([+-]?)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;

// Banks write amounts as `-10.00`, `- 10.00` (Kiwibank) or `1,234.56`.
// Returns whole cents so amounts compare exactly, or undefined when the text is not an amount.
export function amountToCents(amount: string): number | undefined {
  const match = AMOUNT_PATTERN.exec(amount.trim());
  if (!match) return undefined;
  const [, sign, whole, fraction = ''] = match;
  const cents = Number(whole.replace(/,/g, '')) * 100 + Number(fraction.padEnd(2, '0'));
  return sign === '-' && cents !== 0 ? -cents : cents;
}
