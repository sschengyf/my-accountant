# AGENTS.md

Commands, architecture, and the rules and patterns settled for this repository. `PLAN.md` holds the current plan and the reasons behind these rules. `CLAUDE.md` only imports this file.

## Package structure

```mermaid
flowchart LR
  CORE["js-bank-statement-core"]
  L["js-bank-statement-labeller"] --> CORE
  C["js-bank-statement-categorizer"] --> CORE
  SRV["server"] --> C
  SRV --> L
  W["web-client"] -.->|HTTP /api| SRV
```

- `js-bank-statement-core`: pure functions that the labeller and the categorizer must share exactly. No I/O: callers read files and pass strings in.
  - `src/transaction/`: the `Transaction` type, amount parsing (`amountToCents`), calendar-date arithmetic (`daysBetween`, in UTC) and account numbers for comparing (`normalizeAccountNumber`, `accountDigits`).
  - `src/csv/`: the RFC 4180 reader (`parseCsv`, `readRecords`) and writer (`formatCsv`).
  - `src/parsers/`: bank statement CSV text → `Transaction[]`, one parser per bank (`STATEMENT_PARSERS`, `isBank`), and the account numbers a statement names (`statementAccountNumbers`).
  - `src/categories/`: category formatting and alias normalisation, `categories.json` validation (`formatCategory`, `normalizeCategory`, `parseCategoriesConfig`).
  - `src/payee/`: the merchant key (`merchantKey`: `payeeKey` plus the counterparty account's digits).
  - `src/statements/`: merging overlapping statement files per day (`mergeByDay`).
  - `src/labelled/`: the labelled CSV format (`LABELLED_COLUMNS`, `formatLabelled`, `parseLabelled`, `labelledTransaction`, `labelledMerchantKey`), written by the labeller and read by evaluation (and by `train.py`, which reads the `Category`, `Payee`, `Memo` and `Tran Type` columns).
- Anything that turns a bank statement into transactions, or normalises a category or payee, lives in core and nowhere else. Do not add a second implementation in a consuming package.

### Package responsibilities and dependencies

General principles (SOLID, pure functions, errors as values) come from the user's global coding preferences; these are how this repository applies them.

- One responsibility per package:
  - core: the shared domain (statements, CSV, categories, merchant key, labelled format). No I/O.
  - labeller: labelling statements against the ledger. Library plus CLI.
  - categorizer: classification and MoneyWiz CSV, history building, evaluation and training. Library plus CLIs.
  - server (`packages/server`): the only HTTP service and the composition root: routes, use cases, storage implementations, config and environment.
  - web-client (`packages/web-client`): the UI (Svelte 5, Vite, Pico.css). It talks to the server only through the API in `docs/server-api.md` and keeps its own copy of the response types.
- Dependencies point one way: web-client → server → categorizer and labeller → core. The categorizer and the labeller do not depend on each other, and libraries never depend on Express or HTTP.
- External boundaries are interfaces, so a new implementation is added without changing callers: classifiers (`Classifier`) and storage (`StatementStore`, `LedgerStore`, `HistoryStore` in the server).
- Logic that libraries share with the server (classifying statements, labelling, building history) is exposed as functions that take data and return results; reading and writing files stays with the caller (a CLI or the server).
- A new feature is a new use case or a new implementation of an interface, not a new responsibility added to an existing module.
- Library packages (core, labeller, categorizer) are consumed through their package entry, compiled to `dist/` with type declarations; `src/index.ts` exports only the public API, and CLIs live in their own files (`cli.ts`). Jest in consuming packages maps the imports to the packages' `src/`, so tests need no build. Everything else reads `dist/`: the CLIs rebuild core first, the server's `dev` builds core, labeller and categorizer (nodemon watches their `src/`); before `tsc --noEmit` in a consuming package, build its dependencies (`yarn lerna run build` builds everything in dependency order).
- `@xenova/transformers` is an ES module that jest cannot load: the categorizer's tests mock its ONNX module, and the server's jest maps it to `test/transformers-stub.ts`.

## Commands

### Install dependencies
```sh
nvm use        # Node 24.23.0 from .nvmrc
yarn install --frozen-lockfile
```

### Run the app
```sh
# In Docker: open http://localhost:8080 (web client on 127.0.0.1 only; the server is not published)
docker compose up -d
docker compose logs -f server
docker compose down
docker compose up -d --build   # after code changes; `docker compose restart server` after train-production

# Without Docker, hot reload
OLLAMA_URL=http://localhost:11434 OLLAMA_MODEL=qwen3.6:35b yarn workspace server dev   # 127.0.0.1:3001
yarn workspace web-client dev                                                        # 127.0.0.1:5173
```

### Categorize without the server
```sh
# Statements (files or folders of .csv) → agent-context/money-wiz-<UTC time>Z.csv, summary printed.
# Pass folders: ANZ and Kiwibank file names start with the account number.
# Set OLLAMA_URL and OLLAMA_MODEL to use Ollama (also for dev and eval-all).
yarn workspace js-bank-statement-categorizer categorize <file or folder...>
```

### Build TypeScript packages
```sh
# All packages in dependency order (core, then labeller and categorizer, then server; web client)
yarn lerna run build

# Or one at a time; a package's dependencies must be built before it runs outside its tests
yarn workspace js-bank-statement-core build
yarn workspace js-bank-statement-labeller build
yarn workspace js-bank-statement-categorizer build
yarn workspace server build
yarn workspace web-client build
```

### Test, typecheck, format
```sh
yarn workspace <package> test
yarn test:tooling && npx tsc --noEmit -p tooling   # repo-wide checks (exact versions)
(cd packages/<package> && npx tsc --noEmit -p .)   # the categorizer builds with tsconfig.build.json
yarn workspace web-client run check                 # svelte-check, in place of tsc (`run`: yarn 1 has its own `check`)
npx prettier --check "packages/{js-bank-statement-*,server}/{src,test}/**/*.ts" "packages/web-client/src/**/*.ts" "tooling/*.ts"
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
# The server and the web client (packages/server/Dockerfile, packages/web-client/Dockerfile)
docker compose build
```

### Transaction modeller (Jupyter, Docker only)
```sh
cd packages/transaction-modeller
docker build -t transaction-modeller .
docker run -p 8989:8888 --rm -v $(pwd)/notebooks:/home/jovyan/work transaction-modeller
# Access at http://localhost:8989
```

## Architecture

This is a Lerna monorepo with Yarn workspaces. Lerna manages the `packages/js-*` packages, `packages/server` and `packages/web-client` (not `transaction-modeller`). Node modules are hoisted to the root. The current plan is in `PLAN.md`; an overview with diagrams is in `docs/overview.md`.

### Pipeline overview

```
Bank statement CSV (ASB / ANZ / Kiwibank)
  → [optional] js-bank-statement-labeller  — copies categories from existing ledger by date+amount match
  → js-bank-statement-categorizer          — ML inference → Money Wiz CSV
  → server                                 — HTTP: /api/categorize, /api/history
  → web-client                             — the UI at http://localhost:8080
```

### web-client

The UI (`packages/web-client`): Svelte 5 with runes, Vite, Pico.css, no SvelteKit. Two pages, chosen by the URL hash: Categorize (statements → summary → download the CSV) and Update history (MoneyWiz export → per-account counts and the history change). Logic is plain TypeScript in `src/lib/` (`api.ts`, `format.ts`: cards, table rows, badges, the elapsed time), tested with Vitest; components (`src/components/*.svelte`, kebab-case like every file) only display, with shared styles and tone colours in `src/app.css` and no inline `style` attributes (the CSP blocks them). The status badges read the `files` and `ollama` fields of `/api/status`, never the text of its lines. `public/` has the icon and `manifest.webmanifest` for "Add to Dock". Both pages stay mounted, so switching pages keeps a running request's result; the status lives in `app.svelte` and reloads after a history update. Files are shown by position, never by name. In Docker nginx serves the build on port 8080 and proxies `/api` to the server (`nginx.conf`: `Host` passed through, 110 MB bodies, 5-minute timeout, Docker DNS re-resolved every 10 s, a strict Content-Security-Policy).

### server

Express service on port 3001 (`packages/server`), the composition root: `src/index.ts` reads the environment (`CONFIG_DIR`, `DATA_DIR`, `MODELS_DIR`, `PORT`, `OLLAMA_URL`, `OLLAMA_MODEL`) and wires the stores and use cases into the HTTP app. API contract: `docs/server-api.md`.

- `src/use-cases/`: `categorizeStatements` (categorizer's `categorizeFiles`, then each identified and parsed statement saved to `data/raw/<account slug>/upload-<content hash>.csv`) and `refreshHistory` (validate the ledger, label every account and build the history in memory, then back up and replace `raw/moneywiz.csv` and write the labelled files and `history.json`; a failed refresh changes nothing, and accounts not in the ledger yet are skipped). Both take their stores and functions as arguments.
- `src/storage/`: the `StatementStore`, `LedgerStore` and `HistoryStore` interfaces and their file implementations in `DATA_DIR` (ledger backups in `data/backups/ledger/`). Use-case tests use the in-memory stores in `test/memory-stores.ts`.
- `src/http/`: `createApp(deps)` with `/health`, `GET /api/status`, `POST /api/categorize` and `POST /api/history`; `localHost` checks `Host` on every `/api` route and `localOnly` guards the writing endpoints (header `X-Accountant-Client: 1`, local `Origin`); `shutDown` finishes requests in progress on SIGTERM (up to 190 s).
- Docker: `packages/server/Dockerfile` (multi-stage, the sentence embedder downloaded at build time) and `docker-compose.yml` at the root.

### js-bank-statement-categorizer

Library plus CLIs; the server uses its package entry (`src/index.ts`). Key design points:

- `categorizeFiles` (`src/categorize/`) turns uploaded statements into one MoneyWiz CSV and the processing summary: identify → parse → `classifyBatch` → `src/money-wiz/`; it also returns which files were accepted. `defaultDeps(env)` gives it config and history read for each upload, ONNX models from `MODELS_DIR` (default `models/`) and Ollama when configured. The same steps run without the server via `yarn workspace js-bank-statement-categorizer categorize <file or folder...>`, which writes to `agent-context/`.
- `src/pipeline/`: layered classification (`classifyTransactions`): interest and withholding tax (`src/bank-rules/`, fixed Tran Types), account rules (`src/account-rules/`, `config/accounts.json` identifiers), history per account and merchant key (`src/history/`, `data/history.json`), transfer-only Tran Types, then layer 3: ONNX and, when `OLLAMA_URL` and `OLLAMA_MODEL` are set, Ollama, combined by `combineOpinions` (both behind the `Classifier` interface in `src/classifiers/`). Uncertain rows become review results. Missing or invalid files skip their layer with a warning. Thresholds in `pipeline/thresholds.ts`.
- `src/batch/` (`classifyBatch`) classifies several statements, each with its bank's layer-3 classifiers (`Layer3`: ONNX plus the upload's Ollama classifier), then `src/transfers/` (`decideTransfers`) outputs transfers between uploaded accounts on the outgoing side only, with same-batch pairing. `src/statements/` (`identifyStatement`) matches a statement to its account by account number (`accountNumber`, compared with core `normalizeAccountNumber`). Flow in `docs/categorizer-pipeline.md`.
- `src/classifiers/onnx/`: `classifyWithOnnx(transactions, modelPath)` loads an ONNX session per model path on first use and caches it (a failed load is not cached); the server uses `<MODELS_DIR>/<bank>_transaction_classifier.onnx`. The sentence embedder (`Xenova/all-MiniLM-L6-v2`) is loaded on first use and kept (a failed load is not), so importing the categorizer stays cheap.
- `src/classifiers/ollama/`: `ollamaClassifier(config)` for one upload: one `/api/chat` request per account and merchant key (no thinking, temperature 0, reply `{category, confident}` parsed strictly), a per-request timeout and an upload deadline, no retries. The prompt holds category descriptions, account notes and history examples; never account numbers or dates.
- `src/money-wiz/`: the MoneyWiz CSV (`Account` from the identified statement, `Transfers` for transfers on the outgoing side, `[Review] ...` in `Description` for review rows, dates `YYYY-MM-DD`, `Currency: 'NZD'`, `Time: '9:00 AM'`, no `sep=,` row).
- `src/eval/`: the evaluation CLI (`eval-all`): time and merchant splits of the labelled data, training through `transaction-modeller/train.py` in Docker, the full pipeline on the time split, threshold sweeps, metrics per account. Also `train-production`.
- Trained models live in `packages/js-bank-statement-categorizer/models/` (`{bank}_transaction_classifier.onnx` + `{bank}_transaction_categories.json`, the class list). They are written by `train-production` and checked in; `docker-compose.yml` mounts the folder as `MODELS_DIR`, so a retrained model is used after `docker compose restart`.

### js-bank-statement-labeller

Library plus CLIs (no server). `labelAccount(accountDir, ledger, statements)` is pure: it parses an account directory's statements with core, merges overlapping files per day, matches them with the account's rows of the all-accounts MoneyWiz export (`parseLedger`) by date + amount (then ±3 days), and returns the labelled CSV (`Account`, `Category`, `Transfers`, `Counterparty Account` for Kiwibank) and counts. `src/files/` reads and writes the data directory (`listAccountDirs`, `readAccountStatements`, `writeLabelled`). The CLI (`src/cli.ts`, `label-bank-statement`) labels each `data/raw/<bank>-<account>/` with `data/raw/moneywiz.csv` into `data/labelled/`; the server does the same in `refreshHistory`. `suggest-categories` writes the first `config/categories.json`.

### transaction-modeller

Python Jupyter environment (Docker only). `train.py` is the non-interactive training step used by evaluation. Trains a scikit-learn classifier on labeled transaction data using `sentence-transformers` embeddings, exports to ONNX via `skl2onnx`. The exported model and category JSON are then copied to `js-bank-statement-categorizer/models/` to update production inference.

- Main notebook: `notebooks/ml-train-models.ipynb`. Set `bank = 'asb'` or `bank = 'anz'` in the config cell, then run all cells. Outputs `models/{bank}_transaction_classifier.onnx` + `models/{bank}_transaction_categories.json`.

### TypeScript config

All packages extend `tsconfig.base.json` (CommonJS, ES2017 target, strict but `noImplicitAny: false`). Each package compiles to its own `dist/` directory.

## Bank statements

- Statements are CSV only. A file that is not text (for example an xlsx upload) is rejected with a clear error.
- Core reads CSV with its own RFC 4180 parser (quotes, commas inside quotes, `""` escapes, `\r\n`, BOM). Every field is read as text; never let a library guess types (xlsx turned ANZ `DD/MM` dates into US dates and reformatted ASB dates).
- A quote opens a quoted field only at the start of a field; elsewhere it is literal text. An unterminated quoted field is an error.
- Every field is trimmed of leading and trailing whitespace.
- `Transaction.Date` is always `YYYY/MM/DD` and `Amount` is always readable by `amountToCents`: every parser's output passes one shared validation, and a row that fails rejects the file (the error names the row number, not its content). Amounts stay as the bank wrote them.
- Parsers return `{ ok: true, transactions } | { ok: false, error }`; missing header or columns are expected errors, not exceptions.

## MoneyWiz CSV import

How MoneyWiz behaves when it imports a CSV, verified with made-up data in temporary accounts (2026-11-12 to 2026-11-16). Code that writes MoneyWiz CSV relies on these rules; re-test when MoneyWiz is upgraded and something looks different.

- Columns:
  - `Description` is imported and exported.
  - An empty `Category` shows as No Category.
  - Unknown columns (for example `Probability`) are ignored, so their content never reaches MoneyWiz.
- Category separator: import uses `>`; export writes `►`.
- Dates: the format picker depends on the file's content. Choose `YYYY-MM-DD` for both `YYYY-MM-DD` and `YYYY/MM/DD`. When every day in the file is ≤ 12, the default selection (`YYYY-DD-MM`) is wrong.
- Transfers:
  - A row whose `Transfers` column holds another account's name is a transfer, and MoneyWiz creates the other side in that account.
  - If both sides are imported with the same date and amount, they merge into one transfer, whether in one file or across two imports. Two same-day transfers with the same amount stay two.
  - If the two sides have different dates (common between banks), they become two transfers and balances are double counted. That is why only the outgoing side is written.
- Duplicate detection on import:
  - MoneyWiz compares the CSV rows with the transactions already in the account and lists the rows that look like duplicates. Each listed row can be set to Clear & Reconcile (the default), Skip or Import.
  - Matching uses date and amount. Category and `Description` are ignored: a row whose category was filled in still matches the earlier `[Review]` row with an empty category. Whether Payee counts was not tested.
  - Matching is one-to-one: each existing transaction matches at most one CSV row. With 2 identical transactions already in the account and 3 in the CSV, 2 are listed and the third is imported, so legitimate identical transactions are kept.
  - Transfers are matched too: re-importing an outgoing transfer duplicates it in neither account.
  - Clear & Reconcile keeps the existing transaction as it is (its category is not updated) and does not import the CSV row. Re-importing therefore cannot correct a category; review rows are fixed in MoneyWiz.
  - A manually entered transaction with the same date and amount as a bank row is listed as a duplicate too; the user checks the dialog.
  - Consequence: uploads for the same account may overlap transactions already imported. The categorizer keeps no record of what was imported.
- Export:
  - One file holds all accounts, with an `Account` column.
  - It starts with `sep=,`, then one summary row per account (`Name`, `Current balance`), then the transactions.
  - Each transfer appears once per side: `Transfers` columns pointing at each other, the same date, opposite amounts.
  - An empty `Description` is exported as the title MoneyWiz displays: the category with `:` as separator (`Food & Dining:Groceries`) or `Transfer to <account>`. Do not treat an exported `Description` as user-written; read categories from `Category` and `Transfers`.

## Config and data

- `config/` (`CONFIG_DIR`): files the user maintains (`categories.json`, `accounts.json`). Gitignored except `*.example.json`, which hold made-up values and are checked by tests.
- `data/` (`DATA_DIR`): all runtime data, contents gitignored. `data/raw/<bank>-<account-slug>/` holds bank statement CSVs under the names the bank gave them; their date ranges may overlap (merged per day, see `PLAN.md` design decision 2). The bank prefix picks the parser. Only statement directories and `moneywiz.csv` go under `raw/`. Ledger backups go to `data/backups/ledger/` (from `PLAN.md` stage 5). `data/legacy-moneywiz/` held the old single-account MoneyWiz exports for the stage 0 baseline; `raw/moneywiz.csv` replaced them and nothing reads them any more.
- `agent-context/`: files exchanged with the user (samples, reports, drafts). Gitignored, never read by the app.
- Packages do not store data in their own folders. Real financial data never goes into tests or fixtures; use made-up values.

## Code conventions

- Organise by domain: each folder exposes a small public API through `index.ts`; other folders import only from that `index.ts`. Across packages, import only from the package entry.
- Pure functions for logic (normalisation, rule matching, lookup, CSV generation); file reads, HTTP and ONNX inference stay at the edges. Pass functions only what they use (`Pick<Config, 'accounts'>`).
- Expected errors are values (`{ ok: false, error }`), not exceptions. Throw only for programming errors.
- Do not mutate inputs: use `map` / `filter`, copy before sorting.
- Write files in `DATA_DIR` atomically (write a temp file, then rename).
- Unit tests sit next to the code (`foo.ts` → `foo.test.ts`); shared fixtures in `test/fixtures/`.
- Logs never contain account numbers, payee names or amounts; log counts and sources only. File names and paths count too: ANZ and Kiwibank statement names start with the account number, so name a file by its position and report file system errors by their code.
- Code, comments, identifiers and commit messages are in English.

## Tooling

- Yarn workspaces + Lerna, TypeScript (CommonJS, `tsconfig.base.json`), jest with ts-jest, prettier (`.prettierrc`). No ESLint yet: module boundaries are kept by the `index.ts` rule and code review. Migrating to pnpm / ESM / ESLint is in the `PLAN.md` backlog.
- Every version is exact, so an upgrade is always a deliberate change of its own:
  - npm dependencies in every `package.json` (`1.2.3`, never `^`, `~`, `*` or `latest`); installs use the lockfile frozen (`yarn install --frozen-lockfile`).
  - Yarn in `packageManager` (`yarn@1.22.22`), Node in `engines`, `.nvmrc` and the `node:` images (`24.23.0`). Yarn 1 checks `engines` only on `yarn install` and `yarn add` (it refuses another Node version); other commands run on whatever Node the shell has, so run `nvm use` in the repo or set `nvm alias default 24.23.0`.
  - Docker base images to the patch version (`node:24.23.0-slim`, `nginx-unprivileged:1.28.2-alpine`) or a dated tag (the Jupyter image). Tags, not digests: an OS-layer rebuild pushed under the same tag is accepted.
  - Python packages of the modeller: `packages/transaction-modeller/constraints.txt` (the `Dockerfile` lists names only).
  - `tooling/exact-versions.test.ts` checks all of this except the Python constraints: run `yarn test:tooling` (root jest, `tooling/tsconfig.json`) after changing any `package.json`, `.nvmrc` or `Dockerfile`.
  - To upgrade, change the version (Node: in `engines`, `.nvmrc` and the Dockerfiles together), run `yarn install` or rebuild the image, and run every check; for the modeller, see its README and rerun `eval-all`.
- Every change passes, for each touched package: `jest`, `tsc --noEmit`, and `prettier --check`. The web client uses Vitest, `svelte-check` instead of `tsc`, and prettier on its `.ts` files (`.svelte` files are not formatted: that needs `prettier-plugin-svelte`).
- The web client is ESM (`"type": "module"`, bundler resolution); the Node packages stay CommonJS.
- A package with shared fixtures in `test/` typechecks with `tsconfig.json` (`src` and `test`, no emit) and builds with `tsconfig.build.json` (`src` without tests). The categorizer does this.
- Evaluation (`eval-all` in the categorizer) is the yardstick for accuracy changes: rerun it and compare `data/eval/report.json` with the baseline in `PLAN.md`.

## Deployment

- Everything runs in local Docker (`docker compose`, `packages/server/Dockerfile`, `packages/web-client/Dockerfile`), on this machine only. The Slack bot and the GCP deployment were retired in `PLAN.md` stage 7.
