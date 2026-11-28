# my-accountant 👨‍💻

A homemade toolchain to help me manage my finances 🏦.

## Pipeline

```mermaid
flowchart LR
    A[Bank statement CSV] -->|label by date+amount| B[js-bank-statement-labeller]
    B -->|labelled CSV| C[transaction-modeller]
    C -->|ONNX model| D[js-bank-statement-categorizer]
    A -->|"POST /api/categorize"| S[server]
    S --> D
    S -->|Money Wiz CSV| M[MoneyWiz]
    M -->|"ledger export, POST /api/history"| S
    S --> B
```

## Supported banks

Statements are imported as CSV only.

- ASB
- ANZ
- Kiwibank

## Components

- [`js-bank-statement-core`](packages/js-bank-statement-core/README.md) 🧩 — shared code for the labeller and the categorizer: bank statement parsers, CSV reading and writing, category normalisation, the merchant key and the labelled CSV format
- [`js-bank-statement-labeller`](packages/js-bank-statement-labeller/README.md) 🏷️ — labels transactions by matching against an existing ledger
- [`js-bank-statement-categorizer`](packages/js-bank-statement-categorizer/README.md) 🔮 — classification (history, ONNX, Ollama) into a Money Wiz CSV
- [`server`](packages/server/README.md) 🖥️ — the local HTTP service: statements to a Money Wiz CSV, ledger export to a refreshed history ([API](docs/server-api.md))
- [`js-slack-bot`](packages/js-slack-bot/README.md) 🤖 — Slack bot (to be retired)
- [`transaction-modeller`](packages/transaction-modeller/README.md) 🧠 — Jupyter environment for training and exporting the ONNX model

## Setup

```sh
yarn install
```

## Run

```sh
# The server in Docker, port 3001 on 127.0.0.1 only
docker compose up -d
```

## Development

```sh
# Server with hot reload (port 3001)
yarn workspace server dev

# Slack bot (port 3002)
yarn workspace js-slack-bot dev
```

See each package's README for further usage and configuration details.
