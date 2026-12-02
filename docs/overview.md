# Overview

How the packages depend on each other, how data flows between them, and which commands exist. Details per package: [categorizer pipeline](categorizer-pipeline.md), [labeller flow](labeller-flow.md).

## Package dependencies

```mermaid
flowchart BT
  core["js-bank-statement-core<br/>Transaction, CSV, statement parsers,<br/>categories, merchant key, labelled format"]
  labeller["js-bank-statement-labeller<br/>library + CLI: statements + ledger to labelled CSV"]
  categorizer["js-bank-statement-categorizer<br/>library + CLIs: categorize, build-history,<br/>eval, train-production"]
  server["server<br/>HTTP: /api/categorize, /api/history, /upload"]
  slack["js-slack-bot<br/>Slack to the server"]
  modeller["transaction-modeller<br/>Python in Docker: train.py, notebooks"]

  labeller --> core
  categorizer --> core
  web["web-client<br/>UI: Svelte, served by nginx"]
  server --> categorizer
  server --> labeller
  web -.->|HTTP /api| server
  slack -.->|HTTP| server
  categorizer -.->|runs train.py in Docker| modeller
```

- `js-bank-statement-core` has no I/O and no dependencies on the other packages.
- The labeller and the categorizer import core; they do not import each other. The server imports both through their package entries and is the only package that knows HTTP. Outside the server they share data through files: the labeller writes `data/labelled/`, the categorizer's `build-history` and evaluation read it.
- The web client calls the server over HTTP only. The Slack bot calls the server's `/upload` until it is retired. `transaction-modeller` is not a workspace package; evaluation and `train-production` run its `train.py` in its Docker image.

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

  bank -->|"web client: Categorize"| cat["server + categorizer"]
  config --> cat
  history --> cat
  models --> cat
  cat --> csv -->|import, fix review rows| mw
  cat -->|saves each statement| raw
  mw -->|"export all accounts,<br/>web client: Update history"| ledger
  raw --> lab["labeller"]
  ledger --> lab
  lab --> labelled
  labelled -->|build history| history
  labelled -->|train-production| models
  labelled -->|eval-all| report["data/eval/report.json"]
```

Two loops:

- **Every month**: statements → the web client's Categorize page (`POST /api/categorize`; or the `categorize` CLI) → MoneyWiz CSV → import into MoneyWiz, fix and confirm the `[Review]` rows there. The server keeps each statement in `data/raw/<account>/`.
- **Now and then** (refresh history): export the ledger from MoneyWiz and drop it on the Update history page (`POST /api/history`): the server replaces `data/raw/moneywiz.csv` (the old one goes to `data/backups/ledger/`), labels every account and rebuilds `history.json`. `yarn refresh-history` does the same from the command line with files put in place by hand. Retraining the ONNX models (`train-production`) and evaluation (`eval-all`) read the same labelled data.

## Commands

See [Commands in AGENTS.md](../AGENTS.md#commands).
