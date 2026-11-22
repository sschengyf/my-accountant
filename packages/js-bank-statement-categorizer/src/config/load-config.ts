import { CategoriesConfig, parseCategoriesConfig } from 'js-bank-statement-core';
import { accountsPath, categoriesPath, FileState, Parsed, readJsonFile } from '../files';
import { AccountsConfig, parseAccountsConfig } from './accounts-config';

export const loadAccounts = (configDir: string): FileState<AccountsConfig> =>
  readJsonFile(accountsPath(configDir), parseAccountsConfig);

export const loadCategories = (configDir: string): FileState<CategoriesConfig> =>
  readJsonFile(categoriesPath(configDir), (json) => {
    const result = parseCategoriesConfig(json);
    return result.ok ? { ok: true, value: result.config } : result;
  });

// For commands that cannot run without the file: a missing or invalid file becomes an error.
export function requireLoaded<T>(state: FileState<T>, name: string, hint = ''): Parsed<T> {
  if (state.status === 'loaded') return { ok: true, value: state.value };
  const problem = state.status === 'missing' ? 'not found' : `is invalid: ${state.error}`;
  return { ok: false, error: `${name} ${problem}${hint ? `. ${hint}` : ''}` };
}
