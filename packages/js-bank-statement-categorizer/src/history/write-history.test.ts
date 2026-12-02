import fs from 'fs';
import os from 'os';
import path from 'path';
import { labelledRow } from '../../test/fixtures/labelled-row';
import { historyFromLabelled, writeHistory } from './write-history';

const categories = { categories: [{ name: 'Groceries' }], aliases: {} };

describe('writeHistory', () => {
  let dataDir: string;
  beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'data-'));
  });
  afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  const historyFile = () => path.join(dataDir, 'history.json');

  it('writes history.json from labelled rows, leaving out unlabelled rows', () => {
    const rows = [labelledRow(), labelledRow({ Category: '' })];
    expect(writeHistory(dataDir, [{ bank: 'anz', rows }], categories)).toEqual({
      ok: true,
      line: 'history.json: 1 accounts, 1 merchants, 1 rows',
    });
    expect(JSON.parse(fs.readFileSync(historyFile(), 'utf-8')).accounts).toEqual({
      'Mock Account': { 'mock store': { categories: { Groceries: 1 }, transfers: {} } },
    });
  });

  it('keeps the previous file when a category is not in categories.json', () => {
    fs.writeFileSync(historyFile(), 'previous');
    const rows = [labelledRow({ Category: 'Made Up' })];
    expect(writeHistory(dataDir, [{ bank: 'anz', rows }], categories)).toEqual({
      ok: false,
      error: 'Categories not in categories.json: Made Up.',
    });
    expect(fs.readFileSync(historyFile(), 'utf-8')).toBe('previous');
  });
});

describe('historyFromLabelled', () => {
  it('builds the history without writing anything', () => {
    const result = historyFromLabelled([{ bank: 'anz', rows: [labelledRow()] }], categories);
    expect(result.ok && result.history.accounts).toEqual({
      'Mock Account': { 'mock store': { categories: { Groceries: 1 }, transfers: {} } },
    });
  });
});
