import { merchantKey } from './merchant-key';

describe('merchantKey', () => {
  it('is the payee key when there is no counterparty account', () => {
    expect(merchantKey({ Payee: 'Mock Store 1234' })).toBe('mock store');
    expect(merchantKey({ Payee: 'Mock Store', counterpartyAccount: '' })).toBe('mock store');
  });

  it('adds the counterparty account digits', () => {
    expect(merchantKey({ Payee: 'Mock Bank', counterpartyAccount: '00-0000-0000000-01' })).toBe(
      'mock bank 000000000000001',
    );
  });

  it('keeps the same key with or without dashes', () => {
    expect(merchantKey({ Payee: 'Mock Bank', counterpartyAccount: '000000000000001' })).toBe(
      merchantKey({ Payee: 'Mock Bank', counterpartyAccount: '00-0000-0000000-01' }),
    );
  });

  it('is the account digits alone when the payee key is empty', () => {
    expect(merchantKey({ Payee: '1234', counterpartyAccount: '00-0000-0000000-01' })).toBe(
      '000000000000001',
    );
    expect(merchantKey({ Payee: '1234' })).toBe('');
  });
});
