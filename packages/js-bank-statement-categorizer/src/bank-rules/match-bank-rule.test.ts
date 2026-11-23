import { transaction } from '../../test/fixtures/transaction';
import { matchBankRule } from './match-bank-rule';

const match = (overrides: Parameters<typeof transaction>[0]) =>
  matchBankRule(transaction(overrides));

describe('matchBankRule', () => {
  it.each(['Credit Interest Paid', 'INTEREST CREDIT', 'INT'])(
    'takes %s credits as interest',
    (type) => {
      expect(match({ 'Tran Type': type, Payee: 'Mock Bank', Amount: '1.23' })).toBe('Interest');
    },
  );

  it.each(['Withholding Tax', 'IRD WITHHOLDING TAX'])('takes %s debits as tax', (type) => {
    expect(match({ 'Tran Type': type, Payee: '', Amount: '-0.12' })).toBe('Taxes');
  });

  it('takes an ASB DEBIT as tax only when the payee names interest tax', () => {
    expect(match({ 'Tran Type': 'DEBIT', Payee: 'Mock Interest Tax', Amount: '-0.12' })).toBe(
      'Taxes',
    );
    expect(match({ 'Tran Type': 'DEBIT', Payee: 'Mock Fee', Amount: '-5.00' })).toBeUndefined();
    expect(match({ 'Tran Type': 'DEBIT', Payee: 'Mock Tax', Amount: '-5.00' })).toBeUndefined();
  });

  it('ignores rows in the wrong direction', () => {
    expect(match({ 'Tran Type': 'INT', Payee: 'Mock Bank', Amount: '-1.23' })).toBeUndefined();
    expect(match({ 'Tran Type': 'Withholding Tax', Amount: '0.12' })).toBeUndefined();
    expect(
      match({ 'Tran Type': 'DEBIT', Payee: 'Mock Interest Tax', Amount: '0.12' }),
    ).toBeUndefined();
  });

  it('reads Kiwibank amounts with a space after the sign', () => {
    expect(match({ 'Tran Type': 'IRD WITHHOLDING TAX', Amount: '- 0.12' })).toBe('Taxes');
  });

  it('ignores other rows and amounts that are not numbers', () => {
    expect(match({ 'Tran Type': 'EFTPOS', Amount: '-1.00' })).toBeUndefined();
    expect(match({ 'Tran Type': 'INT', Amount: 'n/a' })).toBeUndefined();
  });
});
