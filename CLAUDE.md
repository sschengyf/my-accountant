# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

### Install dependencies
```sh
yarn install
```

### Develop (hot reload with nodemon + ts-node)
```sh
# Categorizer service (port 3001)
yarn workspace js-bank-statement-categorizer dev

# Slack bot (port 3002)
yarn workspace js-slack-bot dev
```

### Build TypeScript packages
```sh
# All packages in dependency order (core first)
yarn lerna run build

# Or one at a time; js-bank-statement-core must be built before the labeller or categorizer run outside jest
yarn workspace js-bank-statement-core build
yarn workspace js-bank-statement-categorizer build
yarn workspace js-slack-bot build
```

### Test, typecheck, format
```sh
yarn workspace <package> test
(cd packages/<package> && npx tsc --noEmit -p .)   # the categorizer builds with tsconfig.build.json
npx prettier --check "packages/js-bank-statement-*/src/**/*.ts"
```

### Run labeller CLI
```sh
# Labels raw/<account dir>/*.csv with raw/moneywiz.csv (DATA_DIR, default <repo>/data); no args = all dirs
yarn workspace js-bank-statement-labeller label-bank-statement [account-dir...]

# First config/categories.json from raw/moneywiz.csv (never overwrites)
yarn workspace js-bank-statement-labeller suggest-categories
```

### History and production models
```sh
# Labeller, then build-history (data/labelled → data/history.json)
yarn refresh-history
yarn workspace js-bank-statement-categorizer build-history

# Train each bank's production ONNX model on all labelled rows, then copy it into the categorizer's models/
yarn workspace js-bank-statement-categorizer train-production
```

### Evaluate the categorizer
```sh
# Split data/labelled into data/eval, train ONNX per bank in the transaction-modeller image, run the pipeline, report (data/eval/report.json)
yarn workspace js-bank-statement-categorizer eval-all
```

### Build Docker images
```sh
# Base image (must be built first)
yarn build:image:base

# Service images
yarn build:image:js-bank-statement-categorizer
yarn build:image:js-slack-bot
```

### Transaction modeller (Jupyter, Docker only)
```sh
cd packages/transaction-modeller
docker build -t transaction-modeller .
docker run -p 8989:8888 --rm -v $(pwd)/notebooks:/home/jovyan/work transaction-modeller
# Access at http://localhost:8989
```

## Architecture

This is a Lerna monorepo with Yarn workspaces. Lerna only manages the `packages/js-*` packages (not `transaction-modeller`). Node modules are hoisted to the root. Rules and conventions are in `AGENTS.md`; the current plan is in `PLAN.md`.

Runtime data lives in `data/` (gitignored; statements in `data/raw/<bank>-<account>/`, `history.json`), user config in `config/` (`categories.json`, `accounts.json`), files exchanged with the user in `agent-context/`.

### Pipeline overview

```
Bank statement CSV (ASB / ANZ / Kiwibank)
  → [optional] js-bank-statement-labeller  — copies categories from existing ledger by date+amount match
  → js-bank-statement-categorizer          — ML inference → Money Wiz CSV
  → js-slack-bot                           — Slack UI: receives upload, calls categorizer, posts CSV back
```

### js-bank-statement-core

Shared, I/O-free code used by the labeller and the categorizer: the `Transaction` type with amount (`amountToCents`) and date (`daysBetween`) helpers, CSV reading and writing (`parseCsv`, `readRecords`, `formatCsv`), one CSV statement parser per bank (`STATEMENT_PARSERS`, `isBank`), category normalisation and `categories.json` validation (`formatCategory`, `normalizeCategory`, `parseCategoriesConfig`), the merchant key (`merchantKey`: `payeeKey` plus the counterparty account's digits, `accountDigits`), account numbers for comparing (`normalizeAccountNumber`) and in statements (`statementAccountNumbers`) and the labelled CSV format (`LABELLED_COLUMNS`, `formatLabelled`, `parseLabelled`, `labelledTransaction`, `labelledMerchantKey`). Parsers take CSV text and return `{ ok: true, transactions } | { ok: false, error }`. CSV is read with core's own RFC 4180 parser (every field as text, trimmed); dates are normalised to `YYYY/MM/DD`. Statements are CSV only; xlsx is rejected.

### js-bank-statement-categorizer

Express API on port 3001. Key design points:

- `POST /upload` accepts one or more statements (multipart field `files`, in memory) and returns one MoneyWiz CSV, with the processing summary in the `X-Categorize-Summary` header (`src/categorize/`: identify → parse → `classifyBatch` → `src/money-wiz/`). The same steps run without the server via `yarn workspace js-bank-statement-categorizer categorize <file or folder...>`, which writes to `agent-context/`.
- `src/pipeline/`: layered classification (`classifyTransactions`): interest and withholding tax (`src/bank-rules/`, fixed Tran Types), account rules (`src/account-rules/`, `config/accounts.json` identifiers), history per account and merchant key (`src/history/`, `data/history.json`), transfer-only Tran Types, then layer 3: ONNX and, when `OLLAMA_URL` and `OLLAMA_MODEL` are set, Ollama, combined by `combineOpinions` (both behind the `Classifier` interface in `src/classifiers/`). Uncertain rows become review results. Missing or invalid files skip their layer with a warning. Thresholds in `pipeline/thresholds.ts`.
- `src/batch/` (`classifyBatch`) classifies several statements, each with its bank's layer-3 classifiers (`Layer3`: ONNX plus the upload's Ollama classifier), then `src/transfers/` (`decideTransfers`) outputs transfers between uploaded accounts on the outgoing side only, with same-batch pairing. `src/statements/` (`identifyStatement`) matches a statement to its account by account number (`accountNumber`, compared with core `normalizeAccountNumber`). Flow in `docs/categorizer-pipeline.md`.
- `src/classifiers/onnx/`: `classifyWithOnnx(transactions, modelPath)` loads an ONNX session per model path on first use and caches it (a failed load is not cached); `/upload` uses `models/<bank>_transaction_classifier.onnx`. The sentence embedder (`Xenova/all-MiniLM-L6-v2`) is a module-level promise `await`ed inside the function, so it is initialised once.
- `src/classifiers/ollama/`: `ollamaClassifier(config)` for one upload: one `/api/chat` request per account and merchant key (no thinking, temperature 0, reply `{category, confident}` parsed strictly), a per-request timeout and an upload deadline, no retries. The prompt holds category descriptions, account notes and history examples; never account numbers or dates.
- `src/money-wiz/`: the MoneyWiz CSV (`Account` from the identified statement, `Transfers` for transfers on the outgoing side, `[Review] ...` in `Description` for review rows, dates `YYYY-MM-DD`, `Currency: 'NZD'`, `Time: '9:00 AM'`, no `sep=,` row).
- `src/eval/`: the evaluation CLI (`eval-all`): time and merchant splits of the labelled data, training through `transaction-modeller/train.py` in Docker, the full pipeline on the time split, threshold sweeps, metrics per account. Also `train-production`.
- Trained models live in `packages/js-bank-statement-categorizer/models/` (`{bank}_transaction_classifier.onnx` + `{bank}_transaction_categories.json`, the class list). They are written by `train-production`, checked in and referenced relative to `__dirname`.

### js-slack-bot

Slack Bolt app on port 3002. Requires ngrok for local Slack webhook delivery.

- `file_shared` event: downloads file from Slack, saves to `files/`, POSTs to categorizer, uploads resulting CSV back to the same channel, then deletes the temp file.
- Skips files uploaded by the bot itself (prevents loops).
- GCP auth: when `DEPLOYMENT_ENV=gcp`, fetches a Google Cloud identity token for IAM-authenticated calls to Cloud Run (`google-auth-library`).

Required env vars (copy from `.env.example`):
```
SLACK_BOT_TOKEN
SLACK_SIGNING_SECRET
CATEGORIZER_API_URL
DEPLOYMENT_ENV   # "local" or "gcp"
```

### js-bank-statement-labeller

CLI only (no server). For each account directory `data/raw/<bank>-<account>/`: parses every statement with core and merges overlapping files per day, reads the account's rows from the all-accounts MoneyWiz export `data/raw/moneywiz.csv`, matches by date + amount (then ±3 days), and writes `data/labelled/<bank>-<account>.csv` with `Account`, `Category`, `Transfers` and `Counterparty Account` (Kiwibank only). `suggest-categories` writes the first `config/categories.json`.

### transaction-modeller

Python Jupyter environment (Docker only). `train.py` is the non-interactive training step used by evaluation. Trains a scikit-learn classifier on labeled transaction data using `sentence-transformers` embeddings, exports to ONNX via `skl2onnx`. The exported model and category JSON are then copied to `js-bank-statement-categorizer/models/` to update production inference.

- Main notebook: `notebooks/ml-train-models.ipynb`. Set `bank = 'asb'` or `bank = 'anz'` in the config cell, then run all cells. Outputs `models/{bank}_transaction_classifier.onnx` + `models/{bank}_transaction_categories.json`.

### TypeScript config

All packages extend `tsconfig.base.json` (CommonJS, ES2017 target, strict but `noImplicitAny: false`). Each package compiles to its own `dist/` directory.
