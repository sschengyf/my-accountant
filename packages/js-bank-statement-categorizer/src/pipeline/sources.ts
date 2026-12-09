import { CategoriesConfig } from 'js-bank-statement-core';
import { AccountsConfig, loadAccounts, loadCategories } from '../config';
import { FileState } from '../files';
import { History, historyStats, loadHistory } from '../history';

// The files the pipeline reads. Each may be missing or invalid; the pipeline then skips
// the layer that needs it and warns.
export type PipelineSources = {
  accounts: FileState<AccountsConfig>;
  categories: FileState<CategoriesConfig>;
  history: FileState<History>;
};

export const loadSources = (configDir: string, dataDir: string): PipelineSources => ({
  accounts: loadAccounts(configDir),
  categories: loadCategories(configDir),
  history: loadHistory(dataDir),
});

const statusLine = <T>(name: string, state: FileState<T>, describe: (value: T) => string) =>
  state.status === 'loaded'
    ? `${name}: loaded (${describe(state.value)})`
    : state.status === 'missing'
      ? `${name}: missing`
      : `${name}: invalid (${state.error})`;

// Each file's state by name, for clients that show it without reading the status lines.
export type SourceState = { name: string; state: FileState<unknown>['status'] };

export const sourceStates = (sources: PipelineSources): SourceState[] => [
  { name: 'accounts.json', state: sources.accounts.status },
  { name: 'categories.json', state: sources.categories.status },
  { name: 'history.json', state: sources.history.status },
];

// One line per file for the startup log: counts only, no content.
export const sourceStatus = (sources: PipelineSources): string[] => [
  statusLine('accounts.json', sources.accounts, (c) => `${c.accounts.length} accounts`),
  statusLine('categories.json', sources.categories, (c) => `${c.categories.length} categories`),
  statusLine('history.json', sources.history, (h) => {
    const stats = historyStats(h);
    return `${stats.accounts} accounts, ${stats.merchants} merchants`;
  }),
];

const problem = <T>(state: FileState<T>) =>
  state.status === 'missing'
    ? 'missing'
    : state.status === 'invalid'
      ? `invalid (${state.error})`
      : '';

// What a missing or invalid file, or an account accounts.json does not list, means for one run.
export function sourceWarnings(sources: PipelineSources, account: string): string[] {
  const { accounts, categories, history } = sources;
  return [
    accounts.status !== 'loaded' && `accounts.json ${problem(accounts)}: account rules skipped.`,
    accounts.status === 'loaded' &&
      !accounts.value.accounts.some((a) => a.moneyWizName === account) &&
      `Account "${account}" is not in accounts.json: account rules and history skipped.`,
    history.status !== 'loaded' && `history.json ${problem(history)}: history skipped.`,
    categories.status !== 'loaded' &&
      `categories.json ${problem(categories)}: categories cannot be checked and go to review.`,
  ].filter((warning): warning is string => typeof warning === 'string');
}
