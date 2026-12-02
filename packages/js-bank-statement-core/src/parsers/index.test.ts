import { isBank, STATEMENT_PARSERS } from '.';

describe('isBank', () => {
  it('accepts the supported banks', () => {
    expect(Object.keys(STATEMENT_PARSERS).every(isBank)).toBe(true);
  });

  it('rejects other names, including object prototype keys', () => {
    expect(isBank('westpac')).toBe(false);
    expect(isBank('toString')).toBe(false);
  });
});
