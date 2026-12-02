import fs from 'fs';
import os from 'os';
import path from 'path';
import { loadAccounts, loadCategories, requireLoaded } from './load-config';

describe('loading config files', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'config-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const write = (name: string, content: string) => fs.writeFileSync(path.join(dir, name), content);

  it('reports a missing file', () => {
    expect(loadAccounts(dir)).toEqual({ status: 'missing' });
  });

  it('reports invalid JSON without its content', () => {
    write('accounts.json', '{ "accounts": [ mock-0001 ] }');
    expect(loadAccounts(dir)).toEqual({ status: 'invalid', error: 'not valid JSON' });
  });

  it('reports a validation error', () => {
    write('accounts.json', '{ "accounts": [{ "moneyWizName": "" }] }');
    expect(loadAccounts(dir)).toEqual({
      status: 'invalid',
      error: 'accounts[0] needs a non-empty "moneyWizName".',
    });
  });

  it('loads valid files', () => {
    write('accounts.json', '{ "accounts": [{ "moneyWizName": "Mock Everyday" }] }');
    write('categories.json', '{ "categories": [{ "name": "Groceries" }] }');
    expect(loadAccounts(dir)).toEqual({
      status: 'loaded',
      value: { accounts: [{ moneyWizName: 'Mock Everyday', identifiers: [] }] },
    });
    expect(loadCategories(dir)).toEqual({
      status: 'loaded',
      value: { categories: [{ name: 'Groceries' }], aliases: {} },
    });
  });

  it('turns a missing or invalid file into an error for commands that need it', () => {
    expect(requireLoaded({ status: 'missing' }, 'config/categories.json', 'Create it.')).toEqual({
      ok: false,
      error: 'config/categories.json not found. Create it.',
    });
    expect(requireLoaded({ status: 'invalid', error: 'not valid JSON' }, 'x.json')).toEqual({
      ok: false,
      error: 'x.json is invalid: not valid JSON',
    });
    expect(requireLoaded({ status: 'loaded', value: 1 }, 'x.json')).toEqual({ ok: true, value: 1 });
  });
});
