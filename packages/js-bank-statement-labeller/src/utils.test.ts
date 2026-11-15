import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { normalizeLedgerDate, writeFileAtomic } from './utils';

describe('normalizeLedgerDate', () => {
  it('converts M/DD/YY to YYYY/MM/DD', () => {
    expect(normalizeLedgerDate('3/22/26')).toBe('2026/03/22');
  });

  it('converts M/D/YY to YYYY/MM/DD', () => {
    expect(normalizeLedgerDate('3/9/26')).toBe('2026/03/09');
  });

  it('pads single-digit month and day', () => {
    expect(normalizeLedgerDate('1/5/26')).toBe('2026/01/05');
  });

  it('returns the string unchanged if already in YYYY/MM/DD format', () => {
    expect(normalizeLedgerDate('2026/03/22')).toBe('2026/03/22');
  });
});

describe('writeFileAtomic', () => {
  it('writes the content and leaves no temp file behind', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'labeller-'));
    const filePath = path.join(dir, 'out.csv');
    writeFileAtomic(filePath, 'a,b\n');
    expect(fs.readFileSync(filePath, 'utf-8')).toBe('a,b\n');
    expect(fs.readdirSync(dir)).toEqual(['out.csv']);
    fs.rmSync(dir, { recursive: true });
  });
});
