import { amountToCents } from './amount';

describe('amountToCents', () => {
  it.each([
    ['-10.00', -1000],
    ['- 30.00', -3000],
    ['6.00', 600],
    ['+5', 500],
    ['1,234.56', 123456],
    ['-1,234.5', -123450],
    [' 0.07 ', 7],
    ['-0.00', 0],
  ])('reads %j as %d cents', (amount, cents) => {
    expect(amountToCents(amount)).toBe(cents);
  });

  it.each(['', 'abc', '10.001', '1,23.00', '--5', '5-'])('rejects %j', (amount) => {
    expect(amountToCents(amount)).toBeUndefined();
  });
});
