# Overview

How the packages depend on each other, how data flows between them, and which commands exist. Details per package: [categorizer pipeline](categorizer-pipeline.md), [labeller flow](labeller-flow.md).

## Package dependencies

```mermaid
flowchart BT
  core["js-bank-statement-core<br/>Transaction, CSV, statement parsers,<br/>categories, merchant key, labelled format"]
  labeller["js-bank-statement-labeller<br/>CLI: statements + ledger to labelled CSV"]
  categorizer["js-bank-statement-categorizer<br/>HTTP upload, categorize CLI,<br/>build-history, eval, train-production"]
  slack["js-slack-bot<br/>Slack to the categorizer"]
  modeller["transaction-modeller<br/>Python in Docker: train.py, notebooks"]

  labeller --> core
  categorizer --> core
  slack -.->|HTTP| categorizer
  categorizer -.->|runs train.py in Docker| modeller
```

- `js-bank-statement-core` has no I/O and no dependencies on the other packages.
- The labeller and the categorizer import core; they do not import each other. They share data through files: the labeller writes `data/labelled/`, the categorizer's `build-history` and evaluation read it.
- The Slack bot only calls the categorizer over HTTP. `transaction-modeller` is not a workspace package; evaluation and `train-production` run its `train.py` in its Docker image.

## Data flow

```mermaid
flowchart LR
  bank[("Bank statements<br/>ASB / ANZ / Kiwibank CSV")]
  mw[("MoneyWiz")]
  raw["data/raw/(account)/*.csv"]
  ledger["data/raw/moneywiz.csv"]
  labelled["data/labelled/*.csv"]
  history["data/history.json"]
  models["categorizer models/*.onnx"]
  config["config/accounts.json<br/>config/categories.json"]
  csv["MoneyWiz CSV"]

  bank -->|upload or categorize CLI| cat["categorizer"]
  config --> cat
  history --> cat
  models --> cat
  cat --> csv -->|import, fix review rows| mw
  mw -->|export all accounts| ledger
  bank -->|copied by hand| raw
  raw --> lab["labeller"]
  ledger --> lab
  lab --> labelled
  labelled -->|build-history| history
  labelled -->|train-production| models
  labelled -->|eval-all| report["data/eval/report.json"]
```

Two loops:

- **Every month**: statements → categorizer → MoneyWiz CSV → import into MoneyWiz, fix and confirm the `[Review]` rows there.
- **Now and then** (refresh history): export the ledger to `data/raw/moneywiz.csv`, put the statements in `data/raw/<account>/`, run `yarn refresh-history` (labeller, then `build-history`). Retraining the ONNX models (`train-production`) and evaluation (`eval-all`) read the same labelled data.

## Commands

See [Commands in AGENTS.md](../AGENTS.md#commands).
