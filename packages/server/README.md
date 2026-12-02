# `server`

The local HTTP service: bank statements to a MoneyWiz CSV, and a MoneyWiz export to a refreshed history. It is the only HTTP service and the composition root; the work is done by the categorizer and labeller libraries. API: [`docs/server-api.md`](../../docs/server-api.md).

## Run

In Docker, from the repo root:

```sh
docker compose up -d          # build if needed, start, restart with Docker
docker compose logs -f server
docker compose down
docker compose up -d --build  # after code changes
docker compose restart server # after train-production, to load the new models
```

- The server is not published on the host: the web client (http://localhost:8080) proxies `/api` and `/upload` to it over the compose network. The local Slack bot uses `CATEGORIZER_API_URL=http://localhost:8080`.
- `config/` is mounted read-only, `data/` read-write (statements are saved, history is rebuilt), and the categorizer's `models/` read-only as `MODELS_DIR`.
- Ollama runs on the Mac: `OLLAMA_URL` defaults to `http://host.docker.internal:11434` and `OLLAMA_MODEL` to `qwen3.6:35b`; set either in the shell or in `.env` to change it, or set `OLLAMA_URL=` (empty) for ONNX only. `/api/status` says whether Ollama answers.
- Set Docker Desktop to start at login, or the service is not running after the Mac restarts.
- The container runs as the `node` user (uid 1000). Docker Desktop for Mac maps file ownership on mounts; on a Linux host, `data/` must be writable by uid 1000.

Without Docker, with hot reload:

```sh
OLLAMA_URL=http://localhost:11434 OLLAMA_MODEL=qwen3.6:35b yarn workspace server dev
```

## Environment

| Variable | Default | |
|---|---|---|
| `PORT` | `3001` | |
| `CONFIG_DIR` | `<repo>/config` | `/config` in Docker |
| `DATA_DIR` | `<repo>/data` | `/data` in Docker |
| `MODELS_DIR` | the categorizer's `models/` | `/models` in Docker |
| `OLLAMA_URL`, `OLLAMA_MODEL` | not set: ONNX only | see the categorizer README for the timeouts |

## Structure

- `src/index.ts`: reads the environment, wires stores and use cases into the app, listens, shuts down gracefully on SIGTERM (requests in progress get up to 190 s; compose waits 200 s).
- `src/use-cases/`: `categorizeStatements` and `refreshHistory`, with their stores and functions passed in.
- `src/storage/`: the store interfaces and their file implementations; tests use `test/memory-stores.ts`.
- `src/http/`: routes, upload limits, the local-only guard for writing endpoints, shutdown.

## Test

```sh
yarn workspace server test
yarn lerna run build && (cd packages/server && npx tsc --noEmit -p .)
```
