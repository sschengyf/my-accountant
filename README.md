# my-accountant 👨‍💻

A homemade toolchain to help me manage my finances 🏦. It turns bank statements into a CSV that MoneyWiz imports, with every transaction already categorized or marked for review, and learns from the MoneyWiz ledger after each round.

Everything runs on this machine: statements, the ledger and the models never leave it, and the web page is reachable from this machine only.

## How it works

```mermaid
flowchart LR
  bank[Bank statement CSVs] -->|Categorize| web[Web page<br/>localhost:8080]
  web --> server[server]
  server -->|history, account rules,<br/>ONNX, Ollama| csv[MoneyWiz CSV]
  csv -->|import, fix review rows| mw[MoneyWiz]
  mw -->|ledger export, Update history| web
  server -->|label statements against the ledger| history[history.json]
  history --> server
```

1. **Categorize**: drop the statements of any accounts and dates on the web page and download one CSV. Each row is classified in layers: interest and tax, account rules for transfers, your own history per account and merchant, then an ONNX model and (optionally) a local LLM through Ollama. Rows nobody is sure about get `[Review]` in the description.
2. **MoneyWiz**: import the CSV, then search for `[Review]` and set those categories. MoneyWiz stays the source of truth; the web page never edits single rows.
3. **Update history**: export the ledger from MoneyWiz and upload it on the web page. The statements saved in step 1 are matched against it, so the next round knows your corrections.

## Supported banks

Statements are imported as CSV only, under the file names the banks gave them.

- ASB
- ANZ
- Kiwibank

## Requirements

- Docker Desktop (set it to start at login, or the service is not running after a restart).
- For development and the command line tools: Node 24.23.0 (`.nvmrc`; with nvm, `nvm use`) and Yarn 1.22.22 (`corepack enable` picks it up from `package.json`).
- Optional: [Ollama](https://ollama.com) with a model (default `qwen3.6:35b`). Without it, classification uses ONNX only.

## First-time setup

```sh
nvm use
yarn install --frozen-lockfile
```

1. `config/accounts.json`: your accounts, from [`config/accounts.example.json`](config/accounts.example.json): the MoneyWiz name, bank and account number of each account statements come from, notes, and identifiers for transfer rules.
2. Export the MoneyWiz ledger (all accounts, all dates, dates as `YYYY/MM/DD`) to `data/raw/moneywiz.csv`, then write the first `config/categories.json` from it and edit the descriptions ([format](config/categories.example.json)):

   ```sh
   yarn workspace js-bank-statement-labeller suggest-categories
   ```

3. Put past statements in `data/raw/<bank>-<account slug>/` (for example `data/raw/asb-everyday/`) and build the history:

   ```sh
   yarn refresh-history
   ```

`config/` and `data/` are gitignored except the `*.example.json` files.

## Run

```sh
docker compose up -d           # then open http://localhost:8080
docker compose up -d --build   # after pulling or changing code
docker compose down
```

Set `OLLAMA_URL=` (empty) in `.env` or the shell to run without Ollama, or `OLLAMA_MODEL` to use another model. The page header shows whether Ollama answers.

## Components

- [`js-bank-statement-core`](packages/js-bank-statement-core/README.md) 🧩 — shared code for the labeller and the categorizer: bank statement parsers, CSV reading and writing, category normalisation, the merchant key and the labelled CSV format
- [`js-bank-statement-labeller`](packages/js-bank-statement-labeller/README.md) 🏷️ — labels statements by matching them against the MoneyWiz ledger
- [`js-bank-statement-categorizer`](packages/js-bank-statement-categorizer/README.md) 🔮 — classification (history, ONNX, Ollama) into a MoneyWiz CSV, history building, evaluation and training
- [`server`](packages/server/README.md) 🖥️ — the local HTTP service: statements to a MoneyWiz CSV, ledger export to a refreshed history ([API](docs/server-api.md))
- [`web-client`](packages/web-client/README.md) 🌐 — the local web page
- [`transaction-modeller`](packages/transaction-modeller/README.md) 🧠 — Python in Docker for training and exporting the ONNX models

## Development

```sh
# Server and web client with hot reload (127.0.0.1:3001 and 127.0.0.1:5173)
yarn workspace server dev
yarn workspace web-client dev
```

- [`AGENTS.md`](AGENTS.md): all commands (build, test, typecheck, evaluation, training), the architecture and the rules this repository follows.
- [`docs/overview.md`](docs/overview.md): package dependencies, data flow and commands as diagrams; [`docs/categorizer-pipeline.md`](docs/categorizer-pipeline.md) and [`docs/labeller-flow.md`](docs/labeller-flow.md) go into detail.
- [`PLAN.md`](PLAN.md): the plan, design decisions and backlog.
