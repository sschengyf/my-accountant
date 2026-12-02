import fs from 'fs';
import os from 'os';
import path from 'path';
import { listAccountDirs, readAccountStatements, writeLabelled } from './data-dir';

describe('data directory helpers', () => {
  let dataDir: string;

  beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'labeller-data-'));
    fs.mkdirSync(path.join(dataDir, 'raw', 'anz-mock'), { recursive: true });
    fs.mkdirSync(path.join(dataDir, 'raw', 'asb-mock'));
    fs.writeFileSync(path.join(dataDir, 'raw', 'moneywiz.csv'), 'ledger');
  });

  afterEach(() => fs.rmSync(dataDir, { recursive: true }));

  it('lists the account directories under raw/, not files', () => {
    expect(listAccountDirs(dataDir)).toEqual(['anz-mock', 'asb-mock']);
  });

  it('reads the CSV statements of an account sorted by name', () => {
    const dir = path.join(dataDir, 'raw', 'anz-mock');
    fs.writeFileSync(path.join(dir, 'b.csv'), 'second');
    fs.writeFileSync(path.join(dir, 'A.CSV'), 'first');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'ignored');
    expect(readAccountStatements(dataDir, 'anz-mock')).toEqual([
      { name: 'A.CSV', text: 'first' },
      { name: 'b.csv', text: 'second' },
    ]);
  });

  it('writes labelled/<dir>.csv', () => {
    writeLabelled(dataDir, 'anz-mock', 'labelled rows');
    expect(fs.readFileSync(path.join(dataDir, 'labelled', 'anz-mock.csv'), 'utf-8')).toBe(
      'labelled rows',
    );
  });
});
