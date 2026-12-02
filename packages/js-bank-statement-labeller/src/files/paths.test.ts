import path from 'path';
import { configDirFrom, dataDirFrom, labelledPath, ledgerPath, statementDir } from './paths';

const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');

describe('dataDirFrom', () => {
  it('defaults to the repository data directory', () => {
    expect(dataDirFrom(undefined)).toBe(path.join(repoRoot, 'data'));
  });

  it('uses DATA_DIR when set', () => {
    expect(dataDirFrom('/srv/accountant-data')).toBe('/srv/accountant-data');
  });
});

describe('configDirFrom', () => {
  it('defaults to the repository config directory', () => {
    expect(configDirFrom(undefined)).toBe(path.join(repoRoot, 'config'));
  });

  it('uses CONFIG_DIR when set', () => {
    expect(configDirFrom('/srv/accountant-config')).toBe('/srv/accountant-config');
  });
});

describe('data layout', () => {
  it('places the ledger, statements and labelled output under the data directory', () => {
    expect(ledgerPath('/data')).toBe('/data/raw/moneywiz.csv');
    expect(statementDir('/data', 'anz-go')).toBe('/data/raw/anz-go');
    expect(labelledPath('/data', 'anz-go')).toBe('/data/labelled/anz-go.csv');
  });
});
