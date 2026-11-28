import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileHistoryStore, fileLedgerStore, fileStatementStore } from './file-stores';

describe('file stores', () => {
  let dataDir: string;
  const file = (...parts: string[]) => path.join(dataDir, ...parts);

  beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'server-data-'));
  });
  afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  it('saves statements once per name and lists them by account directory', () => {
    const store = fileStatementStore(dataDir);
    expect(store.list()).toEqual([]);
    expect(store.save('anz-mock', 'upload-b.csv', 'second')).toBe('saved');
    expect(store.save('anz-mock', 'upload-a.csv', 'first')).toBe('saved');
    expect(store.save('anz-mock', 'upload-a.csv', 'first')).toBe('exists');
    expect(store.list()).toEqual([
      {
        accountDir: 'anz-mock',
        statements: [
          { name: 'upload-a.csv', text: 'first' },
          { name: 'upload-b.csv', text: 'second' },
        ],
      },
    ]);
  });

  it('moves the current ledger to backups/ledger/ before writing the new one', () => {
    const store = fileLedgerStore(dataDir);
    expect(store.read()).toBeUndefined();
    store.replace('first', 'moneywiz-1.csv');
    expect(fs.existsSync(file('backups'))).toBe(false);
    store.replace('second', 'moneywiz-2.csv');
    expect(store.read()).toBe('second');
    expect(fs.readFileSync(file('backups', 'ledger', 'moneywiz-2.csv'), 'utf-8')).toBe('first');
    expect(fs.readdirSync(file('raw'))).toEqual(['moneywiz.csv']);
  });

  it('never overwrites a backup with the same name', () => {
    const store = fileLedgerStore(dataDir);
    ['first', 'second', 'third'].forEach((text) => store.replace(text, 'moneywiz-x.csv'));
    expect(fs.readdirSync(file('backups', 'ledger')).sort()).toEqual([
      'moneywiz-x-1.csv',
      'moneywiz-x.csv',
    ]);
    expect(fs.readFileSync(file('backups', 'ledger', 'moneywiz-x.csv'), 'utf-8')).toBe('first');
  });

  it('keeps the current ledger when the new one cannot be written', () => {
    const store = fileLedgerStore(dataDir);
    store.replace('first', 'moneywiz-1.csv');
    fs.mkdirSync(file('backups'));
    fs.writeFileSync(file('backups', 'ledger'), 'a file where the backup folder should be');
    expect(() => store.replace('second', 'moneywiz-2.csv')).toThrow();
    expect(store.read()).toBe('first');
    expect(fs.readdirSync(file('raw'))).toEqual(['moneywiz.csv']);
  });

  it('writes labelled files and history.json, and reads the history back', () => {
    const store = fileHistoryStore(dataDir);
    expect(store.readHistory()).toBeUndefined();
    store.writeLabelled('anz-mock', 'labelled');
    const history = {
      version: 1 as const,
      accounts: { 'ANZ Mock': { 'mock store': { categories: { Groceries: 1 }, transfers: {} } } },
    };
    store.writeHistory(history);
    expect(fs.readFileSync(file('labelled', 'anz-mock.csv'), 'utf-8')).toBe('labelled');
    expect(store.readHistory()).toEqual(history);
  });
});
