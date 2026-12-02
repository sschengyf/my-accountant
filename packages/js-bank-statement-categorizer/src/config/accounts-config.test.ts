import fs from 'fs';
import path from 'path';
import { parseAccountsConfig } from './accounts-config';

const account = (overrides: Record<string, unknown> = {}) => ({
  moneyWizName: 'Mock Everyday',
  identifiers: ['mock-0001'],
  ...overrides,
});

const parse = (accounts: unknown[]) => parseAccountsConfig({ accounts });

describe('parseAccountsConfig', () => {
  it('reads accounts, trimming names and identifiers', () => {
    const result = parse([
      account({
        moneyWizName: ' Mock Everyday ',
        bank: 'anz',
        accountNumber: '01-0000-0000001-00',
        identifiers: [' mock-0001 '],
      }),
      { moneyWizName: 'Mock Broker' },
    ]);
    expect(result).toEqual({
      ok: true,
      value: {
        accounts: [
          {
            moneyWizName: 'Mock Everyday',
            bank: 'anz',
            accountNumber: '01-0000-0000001-00',
            identifiers: ['mock-0001'],
          },
          { moneyWizName: 'Mock Broker', identifiers: [] },
        ],
      },
    });
  });

  it('accepts an uploaded account without an account number: only its files go unidentified', () => {
    expect(parse([account({ bank: 'anz' })])).toMatchObject({ ok: true });
  });

  it('treats account number identifiers that differ only in the suffix as shared', () => {
    const result = parse([
      account({ identifiers: ['00-0000-0000001-01'] }),
      account({ moneyWizName: 'Mock Savings', identifiers: ['00-0000-0000001-001'] }),
    ]);
    expect(result).toEqual({
      ok: false,
      error: 'Accounts share an identifier: "Mock Everyday" and "Mock Savings".',
    });
  });

  it('keeps notes and account numbers', () => {
    const result = parse([account({ notes: 'Mock notes', accountNumber: ' 00-0000-0000000-00 ' })]);
    expect(result.ok && result.value.accounts[0]).toMatchObject({
      notes: 'Mock notes',
      accountNumber: '00-0000-0000000-00',
    });
  });

  it.each([
    [{ accounts: 'x' }, 'Expected an object with an "accounts" array.'],
    [{ accounts: [], extra: 1 }, 'Unknown fields: extra.'],
  ])('rejects the top level %j', (json, error) => {
    expect(parseAccountsConfig(json)).toEqual({ ok: false, error });
  });

  it.each([
    [account({ moneyWizName: ' ' }), 'accounts[0] needs a non-empty "moneyWizName".'],
    [
      account({ bank: 'westpac' }),
      'accounts[0] ("Mock Everyday"): "bank" must be asb, anz or kiwibank.',
    ],
    [account({ notes: 1 }), 'accounts[0] ("Mock Everyday"): "notes" must be a string.'],
    [
      account({ identifiers: 'mock' }),
      'accounts[0] ("Mock Everyday"): "identifiers" must be a list of strings.',
    ],
    [account({ identifer: [] }), 'accounts[0] has unknown fields: identifer.'],
  ])('rejects the account %j', (entry, error) => {
    expect(parse([entry])).toEqual({ ok: false, error });
  });

  it('rejects a short identifier without quoting it', () => {
    const result = parse([account({ identifiers: ['mock-0001', ' 123 '] })]);
    expect(result).toEqual({
      ok: false,
      error: 'accounts[0] ("Mock Everyday"): identifier 2 is shorter than 4 characters.',
    });
  });

  it('counts the length without spaces and dashes', () => {
    expect(parse([account({ identifiers: ['1-2-3'] })])).toEqual({
      ok: false,
      error: 'accounts[0] ("Mock Everyday"): identifier 1 is shorter than 4 characters.',
    });
  });

  it('rejects duplicate account names', () => {
    expect(parse([account(), account({ identifiers: [] })])).toEqual({
      ok: false,
      error: 'Duplicate accounts: Mock Everyday.',
    });
  });

  it('treats identifiers that differ only in spaces and dashes as shared', () => {
    const result = parse([
      account(),
      account({ moneyWizName: 'Mock Savings', identifiers: ['Mock 0001'] }),
    ]);
    expect(result).toEqual({
      ok: false,
      error: 'Accounts share an identifier: "Mock Everyday" and "Mock Savings".',
    });
  });

  it('rejects an identifier shared by two accounts, ignoring case, without quoting it', () => {
    const result = parse([
      account(),
      account({ moneyWizName: 'Mock Savings', identifiers: ['MOCK-0001'] }),
    ]);
    expect(result).toEqual({
      ok: false,
      error: 'Accounts share an identifier: "Mock Everyday" and "Mock Savings".',
    });
  });
});

describe('parseAccountsConfig account numbers', () => {
  it('rejects an account number shared by two accounts, with either suffix, without quoting it', () => {
    const result = parse([
      account({ accountNumber: '01-0000-0000001-01' }),
      account({
        moneyWizName: 'Mock Savings',
        identifiers: [],
        accountNumber: '01-0000-0000001-001',
      }),
    ]);
    expect(result).toEqual({
      ok: false,
      error: 'Accounts share an account number: "Mock Everyday" and "Mock Savings".',
    });
  });
});

describe('config/accounts.example.json', () => {
  it('is a valid accounts config', () => {
    const file = path.resolve(__dirname, '..', '..', '..', '..', 'config', 'accounts.example.json');
    expect(parseAccountsConfig(JSON.parse(fs.readFileSync(file, 'utf-8')))).toMatchObject({
      ok: true,
    });
  });
});
