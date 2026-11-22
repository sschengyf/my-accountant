import { accountDigits } from './account-number';

describe('accountDigits', () => {
  it.each([
    ['00-0000-0000000-01', '000000000000001'],
    ['00 0000 0000000 01', '000000000000001'],
    ['to savings', ''],
  ])('turns %j into %j', (input, digits) => {
    expect(accountDigits(input)).toBe(digits);
  });
});
