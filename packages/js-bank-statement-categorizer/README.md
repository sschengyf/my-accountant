# `js-bank-statement-categorizer`

This service is to categorize the bank statement transactions by trained model.

## Supported banks

| Bank     | Statement format | Date format  |
|----------|-----------------|--------------|
| ASB      | CSV             | `YYYY/MM/DD` |
| ANZ      | CSV             | `DD/MM/YYYY` |
| Kiwibank | CSV             | `YYYY-MM-DD` |

Pass the bank and the MoneyWiz account via query parameters when calling `POST /upload` (e.g. `?bank=kiwibank&account=Kiwibank%20free-up`). Statements are parsed by `js-bank-statement-core`; a non-CSV file (e.g. xlsx) or a file missing the bank's columns returns `400` with an error message. Each bank requires its own trained ONNX model in `models/` (e.g. `kiwibank_transaction_classifier.onnx`). On start the service logs whether `accounts.json`, `categories.json` and `history.json` loaded (counts only).

## Classification pipeline

`src/pipeline/` classifies a statement in layers: interest and withholding tax (`src/bank-rules/`, fixed Tran Types), account rules (`config/accounts.json` identifiers), history per account and merchant key (`DATA_DIR/history.json`), then ONNX for the rest; anything uncertain goes to review. `src/batch/` runs it over several statements at once and then decides transfers across the batch (`src/transfers/`): transfers between uploaded accounts are output on the outgoing side only, with same-batch pairing. `src/statements/` tells which uploaded account a statement belongs to, by the account number in it (ASB header, Kiwibank column, the bank's original file name for ANZ). For now only evaluation uses the batch; `/upload` still calls ONNX directly until stage 3. See [`docs/categorizer-pipeline.md`](../../docs/categorizer-pipeline.md) for the flow, and `config/accounts.example.json` for the accounts format (an account with a `bank` needs an `accountNumber` for its statements to be identified). Thresholds are constants in `src/pipeline/thresholds.ts` (history 0.6, ONNX 0.5), chosen with `eval-all`.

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
  - merchant split: the ONNX layer alone, with a sweep over ONNX thresholds (0 to 0.9);
  - transfers: every bank's time-split test rows as one upload batch, one statement per account. Reports outgoing transfers between uploaded accounts output to the right account, pairs, incoming transfers output as review or booked twice, and incoming rows left out (those that are not ledger transfers are lost income);
  - interest and tax rule: hits over every labelled-file row, by ledger label (rows the ledger never recorded are in no test set).

Time split columns: overall accuracy (review counts as wrong; a transfer is correct only with the right account), spending accuracy, transfers recognised, transfers to the wrong account, transfers given a spending category, spending predicted as a transfer, and review count. Merchant split: accuracy over answered rows, review share and time per row.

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
