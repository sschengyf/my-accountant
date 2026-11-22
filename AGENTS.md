# AGENTS.md

Rules and patterns settled for this repository. `PLAN.md` holds the current plan and the reasons behind these rules; `CLAUDE.md` holds commands and architecture.

## Package structure

```mermaid
flowchart LR
  CORE["js-bank-statement-core"]
  L["js-bank-statement-labeller"] --> CORE
  C["js-bank-statement-categorizer"] --> CORE
  S["js-slack-bot"] -.->|HTTP| C
```

- `js-bank-statement-core`: pure functions that the labeller and the categorizer must share exactly. No I/O: callers read files and pass strings in.
  - `src/transaction/`: the `Transaction` type, amount parsing (`amountToCents`) and calendar-date arithmetic (`daysBetween`, in UTC).
  - `src/csv/`: the RFC 4180 reader (`parseCsv`, `readRecords`) and writer (`formatCsv`).
  - `src/parsers/`: bank statement CSV text → `Transaction[]`, one parser per bank.
  - `src/categories/`: category formatting and alias normalisation, `categories.json` validation.
  - `src/payee/`: the merchant key.
  - `src/labelled/`: the labelled CSV format, written by the labeller and read by evaluation (and by `train.py`, which reads the `Category`, `Payee`, `Memo` and `Tran Type` columns).
- Anything that turns a bank statement into transactions, or normalises a category or payee, lives in core and nowhere else. Do not add a second implementation in a consuming package.
- The Slack bot talks to the categorizer over HTTP and does not depend on core.
- Core is consumed through its package entry (`js-bank-statement-core`), compiled to `dist/`. Jest in consuming packages maps the import to core's `src/`, so tests need no build. Everything else reads `dist/`: `label-bank-statement` and the categorizer's `dev` (nodemon also watches core's `src/`) rebuild core first; before `tsc --noEmit` in a consuming package, build core (`yarn workspace js-bank-statement-core build`, or `lerna run build` for everything in dependency order).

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
- `data/` (`DATA_DIR`): all runtime data, contents gitignored. `data/raw/<bank>-<account-slug>/` holds bank statement CSVs under the names the bank gave them; their date ranges may overlap (merged per day, see `PLAN.md` design decision 2). The bank prefix picks the parser. Only statement directories and `moneywiz.csv` go under `raw/`. `data/legacy-moneywiz/` held the old single-account MoneyWiz exports for the stage 0 baseline; `raw/moneywiz.csv` replaced them and nothing reads them any more.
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
- Every change passes, for each touched package: `jest`, `tsc --noEmit`, and `prettier --check`.
- A package with shared fixtures in `test/` typechecks with `tsconfig.json` (`src` and `test`, no emit) and builds with `tsconfig.build.json` (`src` without tests). The categorizer does this.
- Evaluation (`eval-all` in the categorizer) is the yardstick for accuracy changes: rerun it and compare `data/eval/report.json` with the baseline in `PLAN.md`.

## Deployment and transition

- GCP is frozen at its current version: do not trigger the `Deploy js-bank-statement-categorizer` workflow. Slack keeps using that version until the Discord entry point is stable.
- New versions run in local Docker only. Adding core to the categorizer image is part of stage 5; until then the categorizer image is not expected to build.
