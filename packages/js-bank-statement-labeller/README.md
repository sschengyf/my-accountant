# Bank Statement Labeller

A processor to label the bank statement based on my existing ledger.

## Usage

```bash
yarn install
yarn workspace js-bank-statement-labeller label-bank-statement <BANK_NAME> <STATEMENT_FILE> <LEDGER_FILE> [-o <OUTPUT_FILE>]
```

Relative paths are resolved against the data directory: `DATA_DIR` if set, otherwise `<repo>/data`. Absolute paths are used as given. When the statement is in `raw/<bank>-<account>/`, the output defaults to `labelled/<bank>-<account>.csv`; otherwise pass `-o`. The output is written atomically. `label-bank-statement` rebuilds `js-bank-statement-core` first.

## Supported banks

- `ASB`
- `ANZ`
- `KIWIBANK`

Statements must be CSV; they are parsed by `js-bank-statement-core`.

## Example

```bash
yarn workspace js-bank-statement-labeller label-bank-statement ASB \
  raw/asb-functor-limited/statement-2025-10_2026-10.csv \
  legacy-moneywiz/asb-functor-limited.csv
```

## File format

The ledger file is a Money Wiz CSV export. Rows are matched against the bank statement by **date and amount** (exact match on both).

| Bank     | Statement date format | Ledger date format |
|----------|-----------------------|--------------------|
| ASB      | `YYYY/MM/DD`          | `YYYY/MM/DD`       |
| ANZ      | `DD/MM/YYYY`          | `YYYY/MM/DD`       |
| KIWIBANK | `YYYY-MM-DD`          | `YYYY/MM/DD`       |

Transactions that have no matching ledger entry will have an empty `Category` column in the output and must be labelled manually.
