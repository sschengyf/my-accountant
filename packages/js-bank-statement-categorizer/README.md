# `js-bank-statement-categorizer`

This service is to categorize the bank statement transactions by trained model.

## Supported banks

| Bank     | Statement format | Date format  |
|----------|-----------------|--------------|
| ASB      | CSV             | `YYYY/MM/DD` |
| ANZ      | CSV             | `DD/MM/YYYY` |
| Kiwibank | CSV             | `YYYY-MM-DD` |

Pass the bank and the MoneyWiz account via query parameters when calling `POST /upload` (e.g. `?bank=kiwibank&account=Kiwibank%20free-up`). Statements are parsed by `js-bank-statement-core`; a non-CSV file (e.g. xlsx) or a file missing the bank's columns returns `400` with an error message. Each bank requires its own trained ONNX model in `models/` (e.g. `kiwibank_transaction_classifier.onnx`).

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
- **evaluate** runs the same ONNX inference as `/upload` on each test set and writes `DATA_DIR/eval/report.json`, printing tables per bank and account (time is measured per bank). The report holds counts and account names only. The eval CLI runs with ts-node and is left out of the production build.

Time split columns: overall accuracy (a transfer counts as correct only when predicted as a transfer to the right account), spending accuracy, transfers recognised, transfers given a spending category, spending predicted as a transfer, review count and sources. Merchant split: accuracy over answered rows, review share and time per row.

## Update model

You need to regenerate a model by `transaction-modeller`, then run script `get-models.sh` to copy the trained model in here.

## Commands

1, Build base image at root

```sh
docker build -f Dockerfile -t base .
```

2, Build categorizer image

```sh
docker build -t js-bank-statement-categorizer .
```
