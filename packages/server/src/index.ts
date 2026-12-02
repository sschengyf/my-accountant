import {
  categorizeFiles,
  configDirFrom,
  dataDirFrom,
  defaultDeps,
  encodeSummary,
  loadCategories,
} from 'js-bank-statement-categorizer';
import { createApp, shutDown, SHUTDOWN_TIMEOUT_MS } from './http';
import { fileHistoryStore, fileLedgerStore, fileStatementStore } from './storage';
import { categorizeStatements, refreshHistory } from './use-cases';

// The composition root: environment → stores and use cases → HTTP. Config, data and models come
// from CONFIG_DIR, DATA_DIR and MODELS_DIR; Ollama from OLLAMA_URL and OLLAMA_MODEL.
const env = process.env;
const port = Number(env.PORT ?? 3001);
const dataDir = dataDirFrom(env.DATA_DIR);
const configDir = configDirFrom(env.CONFIG_DIR);
const log = (line: string) => console.log(line);

const categorizer = defaultDeps(env);
const statements = fileStatementStore(dataDir);
const categorize = (files: { name: string; text: string }[]) => categorizeFiles(files, categorizer);

const app = createApp({
  categorize,
  categorizeStatements: (files) => categorizeStatements(files, { categorize, statements }),
  refreshHistory: (ledger) =>
    refreshHistory(ledger, {
      ledger: fileLedgerStore(dataDir),
      statements,
      history: fileHistoryStore(dataDir),
      loadCategories: () => loadCategories(configDir),
      now: () => new Date(),
    }),
  status: async () => ({
    status: categorizer.status(),
    ollama: categorizer.ollamaModel
      ? { model: categorizer.ollamaModel, reachable: await categorizer.ollamaReachable() }
      : null,
  }),
  encodeSummary,
  log,
});

const server = app.listen(port, () => {
  log(`Server running on port ${port}`);
  categorizer.status().forEach(log);
});

const stop = () =>
  shutDown(server, { log, exit: (code) => process.exit(code), timeoutMs: SHUTDOWN_TIMEOUT_MS });
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
