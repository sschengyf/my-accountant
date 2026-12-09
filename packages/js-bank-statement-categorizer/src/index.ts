// The categorizer as a library: statements to a MoneyWiz CSV, and the history built from
// labelled rows. The HTTP service is packages/server; the CLIs are the cli.ts files.
export { categorizeFiles, defaultDeps } from './categorize';
export type {
  AcceptedFile,
  CategorizeDeps,
  CategorizeResult,
  Summary,
  UploadedFile,
} from './categorize';
export type { SourceState } from './pipeline';
export { loadCategories } from './config';
export { configDirFrom, dataDirFrom, historyPath, writeFileAtomic } from './files';
export type { FileState } from './files';
export {
  formatHistoryStats,
  historyFromLabelled,
  historyStats,
  loadHistory,
  serializeHistory,
} from './history';
export type { History, HistoryResult } from './history';
export type { BankFile } from './samples';
