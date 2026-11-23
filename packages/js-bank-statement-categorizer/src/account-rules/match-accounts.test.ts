import { matchAccounts } from './match-accounts';

const accounts = [
  { moneyWizName: 'Mock Savings', identifiers: ['to savings', '00-0000-0000001'] },
  { moneyWizName: 'Mock Broker', identifiers: ['mock broker'] },
  { moneyWizName: 'Mock Everyday', identifiers: ['00-0000-0000002'] },
];

const transaction = (Payee: string, Memo = '', counterpartyAccount?: string) => ({
  Payee,
  Memo,
  counterpartyAccount,
});

describe('matchAccounts', () => {
  it('finds an identifier in the payee or memo, ignoring case', () => {
    expect(matchAccounts(transaction('TO SAVINGS'), 'Mock Everyday', accounts)).toEqual([
      'Mock Savings',
    ]);
    expect(
      matchAccounts(transaction('Transfer', 'ref 00-0000-0000001'), 'Mock Everyday', accounts),
    ).toEqual(['Mock Savings']);
  });

  it('matches the counterparty account by its digits, with or without dashes', () => {
    expect(
      matchAccounts(transaction('Mock Bank', '', '0000000000001'), 'Mock Everyday', accounts),
    ).toEqual(['Mock Savings']);
    expect(
      matchAccounts(transaction('Mock Bank', '', '00-0000-0000001'), 'Mock Everyday', accounts),
    ).toEqual(['Mock Savings']);
  });

  it('matches the counterparty account with a 2- or 3-digit suffix', () => {
    const suffixed = [{ moneyWizName: 'Mock Savings', identifiers: ['00-0000-0000001-01'] }];
    expect(
      matchAccounts(transaction('Mock Bank', '', '00-0000-0000001-001'), 'Mock Everyday', suffixed),
    ).toEqual(['Mock Savings']);
  });

  it('compares only identifiers that are account numbers with the counterparty account', () => {
    const withText = [{ moneyWizName: 'Mock Savings', identifiers: ['card 0000000000001'] }];
    expect(
      matchAccounts(transaction('Mock Bank', '', '0000000000001'), 'Mock Everyday', withText),
    ).toEqual([]);
  });

  it('needs the whole counterparty account to match', () => {
    expect(
      matchAccounts(transaction('Mock Bank', '', '00-0000-0000001-99'), 'Mock Everyday', accounts),
    ).toEqual([]);
  });

  it('never compares identifiers without digits with the counterparty account', () => {
    const textOnly = [{ moneyWizName: 'Mock Savings', identifiers: ['savings'] }];
    expect(
      matchAccounts(transaction('Mock Bank', '', '00-0000-0000001'), 'Mock Everyday', textOnly),
    ).toEqual([]);
  });

  it('skips identifiers that are empty without spaces and dashes', () => {
    const empty = [{ moneyWizName: 'Mock Savings', identifiers: ['- -'] }];
    expect(matchAccounts(transaction('Mock Store'), 'Mock Everyday', empty)).toEqual([]);
  });

  it('returns every account hit, in code-unit order', () => {
    expect(
      matchAccounts(transaction('to savings', 'mock broker'), 'Mock Everyday', accounts),
    ).toEqual(['Mock Broker', 'Mock Savings']);
  });

  it('skips the transaction’s own account', () => {
    expect(matchAccounts(transaction('from 00-0000-0000002'), 'Mock Everyday', accounts)).toEqual(
      [],
    );
  });

  it('does not match across the payee and memo boundary', () => {
    expect(matchAccounts(transaction('mock', 'broker'), 'Mock Everyday', accounts)).toEqual([]);
  });

  it('ignores spaces and dashes in the identifier and the text', () => {
    expect(
      matchAccounts(transaction('Transfer', 'to 00-0000- 0000001 x'), 'Mock Everyday', accounts),
    ).toEqual(['Mock Savings']);
    expect(matchAccounts(transaction('TO-SAVINGS'), 'Mock Everyday', accounts)).toEqual([
      'Mock Savings',
    ]);
  });

  it('uses only the counterparty account when it matches, ignoring text matches', () => {
    expect(
      matchAccounts(transaction('Mock Broker', '', '00-0000-0000001'), 'Mock Everyday', accounts),
    ).toEqual(['Mock Savings']);
  });

  it('falls back to text when the counterparty account matches nothing', () => {
    expect(
      matchAccounts(
        transaction('Mock Broker', '', '99-9999-9999999-99'),
        'Mock Everyday',
        accounts,
      ),
    ).toEqual(['Mock Broker']);
  });

  it('returns nothing when no identifier appears', () => {
    expect(matchAccounts(transaction('Mock Store'), 'Mock Everyday', accounts)).toEqual([]);
  });
});
