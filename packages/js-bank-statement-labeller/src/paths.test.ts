import path from 'path';
import { dataDirFrom, defaultOutputPath, resolveDataPath } from './paths';

describe('dataDirFrom', () => {
  it('defaults to the repository data directory', () => {
    expect(dataDirFrom(undefined)).toBe(path.resolve(__dirname, '..', '..', '..', 'data'));
  });

  it('uses DATA_DIR when set', () => {
    expect(dataDirFrom('/srv/accountant-data')).toBe('/srv/accountant-data');
  });
});

describe('resolveDataPath', () => {
  it('resolves relative paths against the data directory', () => {
    expect(resolveDataPath('raw/anz-go/statement.csv', '/data')).toBe(
      '/data/raw/anz-go/statement.csv',
    );
  });

  it('keeps absolute paths', () => {
    expect(resolveDataPath('/tmp/statement.csv', '/data')).toBe('/tmp/statement.csv');
  });
});

describe('defaultOutputPath', () => {
  it('names the output after the account directory', () => {
    expect(defaultOutputPath('/data/raw/asb-budget/statement-2026-11.csv', 'asb', '/data')).toBe(
      '/data/labelled/asb-budget.csv',
    );
  });

  it('returns undefined when the directory does not match the bank', () => {
    expect(defaultOutputPath('/data/raw/anz-go/statement.csv', 'asb', '/data')).toBeUndefined();
    expect(defaultOutputPath('/tmp/statement.csv', 'asb', '/data')).toBeUndefined();
  });
});
