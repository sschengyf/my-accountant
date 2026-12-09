import fs from 'fs';
import os from 'os';
import path from 'path';
import { loadSources, sourceStates, sourceStatus, sourceWarnings } from './sources';

describe('sources', () => {
  let configDir: string;
  let dataDir: string;
  beforeEach(() => {
    configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'config-'));
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'data-'));
  });
  afterEach(() => {
    fs.rmSync(configDir, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it('reports each file’s state with counts only', () => {
    fs.writeFileSync(
      path.join(configDir, 'accounts.json'),
      '{ "accounts": [{ "moneyWizName": "Mock Everyday", "identifiers": ["mock-0001"] }] }',
    );
    fs.writeFileSync(path.join(configDir, 'categories.json'), '{ "categories": [] }');
    const sources = loadSources(configDir, dataDir);
    expect(sourceStatus(sources)).toEqual([
      'accounts.json: loaded (1 accounts)',
      'categories.json: invalid ("categories" is empty.)',
      'history.json: missing',
    ]);
    expect(sourceStates(sources)).toEqual([
      { name: 'accounts.json', state: 'loaded' },
      { name: 'categories.json', state: 'invalid' },
      { name: 'history.json', state: 'missing' },
    ]);
  });

  it('counts history accounts and merchants', () => {
    fs.writeFileSync(
      path.join(dataDir, 'history.json'),
      JSON.stringify({
        version: 1,
        accounts: { A: { x: { categories: { Fuel: 1 }, transfers: {} } } },
      }),
    );
    expect(sourceStatus(loadSources(configDir, dataDir))[2]).toBe(
      'history.json: loaded (1 accounts, 1 merchants)',
    );
  });

  it('warns about every missing file', () => {
    expect(sourceWarnings(loadSources(configDir, dataDir), 'Mock Everyday')).toEqual([
      'accounts.json missing: account rules skipped.',
      'history.json missing: history skipped.',
      'categories.json missing: categories cannot be checked and go to review.',
    ]);
  });
});
