# Bank Statement Labeller

Labels bank statements with the categories and transfers already recorded in MoneyWiz. The labelled files are the training and history data for the categorizer.

## Usage

```bash
yarn install
yarn workspace js-bank-statement-labeller label-bank-statement [account-dir...]
```

- Reads every CSV statement in `DATA_DIR/raw/<account-dir>/` and the MoneyWiz export of all accounts `DATA_DIR/raw/moneywiz.csv` (exported with dates as `YYYY/MM/DD`). `DATA_DIR` defaults to `<repo>/data`.
- Without arguments, every directory under `raw/` is labelled. One failing account is reported and the others still run; the exit code is 1 if any failed.
- Writes `DATA_DIR/labelled/<account-dir>.csv` atomically and prints a summary of counts per account (no payees or amounts).
- `label-bank-statement` rebuilds `js-bank-statement-core` first.

## As a library

The server's history refresh uses the package entry (`src/index.ts`, built to `dist/` with `yarn workspace js-bank-statement-labeller build`): `parseLedger`, `labelAccount(accountDir, ledger, statements)` (pure: statement texts in, labelled rows, their CSV and counts out) and the data directory helpers `listAccountDirs`, `readAccountStatements` and `writeLabelled`.

## Account directories

- The name is `<bank>-<account slug>`: the bank prefix (`asb`, `anz`, `kiwibank`) picks the parser, and the MoneyWiz account is the one whose slug is the directory name (`ASB Functor Limited` → `asb-functor-limited`).
- Put statements in under the names the bank gave them. Date ranges may overlap: for each day, all rows come from the file whose last date is latest (then the one with the most rows that day, then the first by name). Rows are never de-duplicated one by one, so identical transactions on the same day are kept.

## Matching

Statement rows are matched to the ledger rows of the same account; each ledger row is used at most once. Ledger rows with neither a category nor a transfer account are manual balance adjustments (made instead of recording interest); they are not labels, so they are skipped and counted apart in the summary.

1. Same date and amount (amounts compared in cents).
2. Rows still unmatched look for the same amount within ±3 days. If a row's candidates have different categories or transfer accounts, it is left empty and counted as ambiguous. The others get as many matches as possible, preferring closer dates.

A MoneyWiz row with an unreadable date or amount fails only its own account. Errors and summaries never print payees, amounts or statement file names (ANZ and Kiwibank names start with the account number).

The output has the statement columns plus `Account`, `Category` (formatted with `>` between levels), `Transfers` (the other account of a transfer) and `Counterparty Account` (the other party's account number when the bank gives one, Kiwibank only; part of the categorizer's merchant key). Unmatched rows keep `Category` and `Transfers` empty. Interest rows are expected to stay unmatched (interest was never recorded in MoneyWiz) and are counted separately in the summary; the count is a text search for "interest", so a merchant with that word in its name is counted too.

The labelled files hold Payee and Memo text written partly by other parties. Fields are not escaped for spreadsheets, so a value starting with `=` could run as a formula if a file is opened in Excel or Numbers; read them as data rather than opening them in a spreadsheet.

## First categories.json

```bash
yarn workspace js-bank-statement-labeller suggest-categories
```

Writes `CONFIG_DIR/categories.json` (default `<repo>/config`) from the categories used in `raw/moneywiz.csv`, plus `Interest`, and prints each with its count. It never overwrites an existing file; edit that by hand. See `config/categories.example.json` for the format.
