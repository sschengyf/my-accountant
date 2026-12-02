import { accountDigits, isAccountNumber, normalizeAccountNumber } from './account-number';

describe('accountDigits', () => {
  it.each([
    ['00-0000-0000000-01', '000000000000001'],
    ['00 0000 0000000 01', '000000000000001'],
    ['to savings', ''],
  ])('turns %j into %j', (input, digits) => {
    expect(accountDigits(input)).toBe(digits);
  });
});

describe('normalizeAccountNumber', () => {
  it.each([
    ['00-0000-0000000-001', '000000000000001'],
    ['00-0000-0000000-01', '000000000000001'],
    ['00-0000-0000000-123', '0000000000000123'],
    ['00-0000-0000001', '0000000000001'],
    ['00-0000-00000001-01', '000000000000101'],
    ['00 0000 0000001 001', '000000000000101'],
    ['00-0000- 0000001-01', '000000000000101'],
    ['', ''],
  ])('turns %j into %j', (input, normalized) => {
    expect(normalizeAccountNumber(input)).toBe(normalized);
  });
});

describe('isAccountNumber', () => {
  it.each([
    ['00-0000-0000001-01', true],
    ['00 0000 0000001', true],
    ['to savings', false],
    ['ref 1234', false],
    [' - ', false],
  ])('%j is %j', (text, expected) => {
    expect(isAccountNumber(text)).toBe(expected);
  });
});
