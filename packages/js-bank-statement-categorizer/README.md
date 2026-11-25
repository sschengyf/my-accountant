# `js-bank-statement-categorizer`

This service is to categorize the bank statement transactions by trained model.

## Supported banks

| Bank     | Statement format | Date format  |
|----------|-----------------|--------------|
| ASB      | CSV             | `YYYY/MM/DD` |
| ANZ      | CSV             | `DD/MM/YYYY` |
| Kiwibank | CSV             | `YYYY-MM-DD` |

## Daily use

1. Export statements from the banks as CSV, keeping the file names the banks give them (ANZ statements name the account only in the file name).
2. Upload any number of them, for any accounts and dates, in one go: `POST /upload` with the multipart field `files`, or without the server:

   ```sh
   yarn workspace js-bank-statement-categorizer categorize data/raw/anz-go/ path/to/statement.csv
   ```

   Relative paths are from the repo root; a folder means the `.csv` files directly in it (handy because statement file names hold account numbers, so they stay off the command line). Several files of one account may overlap: they are merged by day. The CSV goes to `agent-context/money-wiz-<UTC time>Z.csv` and the summary is printed.
3. Import the CSV into MoneyWiz with the date format `YYYY-MM-DD`. Where dates overlap with earlier imports, MoneyWiz lists duplicates; the default Clear & Reconcile is fine.
4. In MoneyWiz, search for `[Review]`, set the category or transfer (or delete the row, for an incoming transfer already imported from the other account), and clear the note.

## `POST /upload`

Multipart field `files` (one or more statements; the single `file` field older clients send also works), at most 20 files of 5 MB, kept in memory. Each statement's account and bank come from the statement itself (`src/statements/`), so no query parameters are needed (`bank` and `account` are ignored). The response is one MoneyWiz CSV (`Account`, `Transfers`, `Description`, `Payee`, `Category`, `Date` as `YYYY-MM-DD`, `Time`, `Amount`, `Currency`), with the processing summary as JSON in the `X-Categorize-Summary` header: per file the account (or why it was skipped), rows by source, transfers, incoming transfers left out by account, warnings and import hints. Counts and account names only; at most 4 KB. Overlapping files of one account are merged by day, so shared days are written once. A file that cannot be identified or parsed is skipped and listed; with none left the response is `400` with the summary. The service needs `config/` (set `CONFIG_DIR` in a container): without `accounts.json` no statement can be matched to an account. Each bank needs its trained ONNX model in `models/` (e.g. `kiwibank_transaction_classifier.onnx`). `config/` and `history.json` are read for every upload, so changes apply to the next one; the service logs at startup whether they loaded (counts only) and whether Ollama is configured.

## Classification pipeline

`src/pipeline/` classifies a statement in layers: interest and withholding tax (`src/bank-rules/`, fixed Tran Types), account rules (`config/accounts.json` identifiers), history per account and merchant key (`DATA_DIR/history.json`), then ONNX and, when configured, a local LLM through Ollama for the rest, judging together; anything uncertain goes to review. `src/batch/` runs it over several statements at once and then decides transfers across the batch (`src/transfers/`): transfers between uploaded accounts are output on the outgoing side only, with same-batch pairing. `src/statements/` tells which uploaded account a statement belongs to, by the account number in it (ASB header, Kiwibank column, the bank's original file name for ANZ). `src/categorize/` runs a batch of uploaded files end to end for `/upload` and the `categorize` command, and `src/money-wiz/` writes the CSV, with `[Review] ...` descriptions for review rows. See [`docs/categorizer-pipeline.md`](../../docs/categorizer-pipeline.md) for the flow, and `config/accounts.example.json` for the accounts format (an account with a `bank` needs an `accountNumber` for its statements to be identified). Thresholds are constants in `src/pipeline/thresholds.ts` (history 0.6, ONNX 0.5), chosen with `eval-all`.

## Ollama

Set `OLLAMA_URL` (e.g. `http://localhost:11434`) and `OLLAMA_MODEL` (e.g. `qwen3.6:35b`) to ask a local LLM for a second opinion on rows rules and history did not decide. Optional: `OLLAMA_TIMEOUT_MS` (one request, default 30000) and `OLLAMA_DEADLINE_MS` (one upload, default 180000). Without them, or when Ollama is down, the result is ONNX's alone and the summary says so. The LLM is told each category's `description` from `config/categories.json` and the account's `notes` from `config/accounts.json`: write there how you book things (for example what counts as `Company cost`), since its mistakes are mostly about your own conventions.

## History

```sh
yarn refresh-history                                          # at the repo root: labeller, then build-history
yarn workspace js-bank-statement-categorizer build-history    # labelled files → history.json only
```

`build-history` reads `DATA_DIR/labelled/*.csv` and `config/categories.json` and writes `DATA_DIR/history.json` atomically: per account and merchant key, how often each category and transfer account was recorded. A category missing from `categories.json` stops it and is listed; the old history stays. `refresh-history` stops if the labeller fails for any account. Refresh after putting new statements in `DATA_DIR/raw/` and a new MoneyWiz export in `raw/moneywiz.csv`, ideally after handling review rows in MoneyWiz.

## Evaluation

Measures the categorizer on the labelled data (`DATA_DIR/labelled/`, written by the labeller) with `config/categories.json`. Needs Docker and the `transaction-modeller` image (`cd packages/transaction-modeller && docker build -t transaction-modeller .`).

```sh
yarn workspace js-bank-statement-categorizer eval-all          # split, train, evaluate
yarn workspace js-bank-statement-categorizer eval <split|train|evaluate>
```

- **split** writes `DATA_DIR/eval/<time|merchant>/<bank>/{train,test}.csv` and `eval/splits.json`, removing earlier splits and models:
  - time split: rows after the latest labelled date minus 2 months are the test set (one cutoff for all banks);
  - merchant split: 25% of merchants (merchant keys, seed 42) and all their rows are the test set; spending rows only.

  Only rows with a category or transfer account are used. Categories are normalised with the aliases; one missing from `categories.json` stops the split and is listed.
- **train** runs `packages/transaction-modeller/train.py` in the modeller container for each split and bank, writing `<bank>/model/`. A bank that fails to train is reported and the others go on. The container runs as uid 1000: fine with Docker Desktop; on a Linux host with another uid, make `data/eval` writable by uid 1000.
- **evaluate** writes `DATA_DIR/eval/report.json` and prints tables per bank and account (time is measured per bank). The report holds counts and account names only. The eval CLI runs with ts-node and is left out of the production build.
  - time split: the full pipeline, with history built from the training rows only and the real `config/accounts.json`; accuracy per source, review reasons, transfer errors, and a sweep over history thresholds (0.6 to 1.0);
  - merchant split: the ONNX layer alone, with a sweep over ONNX thresholds (0 to 0.9); with `OLLAMA_URL` and `OLLAMA_MODEL` set, also Ollama alone and ONNX and Ollama combined, and the time split again with both combined;
  - transfers: every bank's time-split test rows as one upload batch, one statement per account. Reports outgoing transfers between uploaded accounts output to the right account, pairs, incoming transfers output as review or booked twice, and incoming rows left out (those that are not ledger transfers are lost income);
  - interest and tax rule: hits over every labelled-file row, by ledger label (rows the ledger never recorded are in no test set).

Time split columns: overall accuracy (review counts as wrong; a transfer is correct only with the right account), spending accuracy, transfers recognised, transfers to the wrong account, transfers given a spending category, spending predicted as a transfer, and review count. Merchant split: rows right and wrong, accuracy over answered rows, review count and share, review rows with a right suggestion, and time per row (per merchant for Ollama).

## Production models

```sh
yarn workspace js-bank-statement-categorizer train-production
```

Trains each bank's model on all its labelled spending rows (categories normalised, transfers left out) in the `transaction-modeller` image under `DATA_DIR/eval/production/<bank>/model/`, then copies `<bank>_transaction_classifier.onnx` and `<bank>_transaction_categories.json` (the class list) into `models/` once both exist. A bank that fails keeps its old model. Restart the categorizer afterwards: models are cached per path.

## Commands

1, Build base image at root

```sh
docker build -f Dockerfile -t base .
```

2, Build categorizer image

```sh
docker build -t js-bank-statement-categorizer .
```
