import {
  categorizeFiles,
  configDirFrom,
  dataDirFrom,
  defaultDeps,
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

const app = createApp({
  categorizeStatements: (files) =>
    categorizeStatements(files, {
      categorize: (uploaded) => categorizeFiles(uploaded, categorizer),
      statements,
    }),
  refreshHistory: (ledger) =>
    refreshHistory(ledger, {
      ledger: fileLedgerStore(dataDir),
      statements,
      history: fileHistoryStore(dataDir),
      loadCategories: () => loadCategories(configDir),
      now: () => new Date(),
    }),
  status: async () => {
    const { lines, files } = categorizer.statusReport();
    return {
      status: lines,
      files,
      ollama: categorizer.ollamaModel
        ? { model: categorizer.ollamaModel, reachable: await categorizer.ollamaReachable() }
        : null,
    };
  },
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
