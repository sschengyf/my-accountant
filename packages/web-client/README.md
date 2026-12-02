# `web-client`

The local web UI: drop bank statements to get one CSV for MoneyWiz, and upload a MoneyWiz export to update the history. Changing categories and confirming transactions happen in MoneyWiz; this page never edits single rows. It talks to the server only through [`docs/server-api.md`](../../docs/server-api.md).

Svelte 5 (runes), Vite, Pico.css; no SvelteKit (the server is `packages/server`) and no UI component library.

## Use

```sh
docker compose up -d     # from the repo root, then open http://localhost:8080
```

1. **Categorize**: drop or choose the statements (CSV, under the names the banks gave them), press Categorize, download the CSV and import it into MoneyWiz with the date format `YYYY-MM-DD`. Rows to check have `[Review]` in the description.
2. **Update history**: after fixing and confirming in MoneyWiz, export all accounts and all dates with dates as `YYYY/MM/DD`, drop the file and press Update history.

The header shows whether the server is reachable and whether Ollama answers (Refresh to check again). Switching pages keeps a running request and its result.

## Develop

```sh
yarn workspace server dev        # the server on 127.0.0.1:3001
yarn workspace web-client dev    # Vite on 127.0.0.1:5173, /api proxied to the server
yarn workspace web-client test   # Vitest
yarn workspace web-client run check  # svelte-check (types); without `run`, yarn 1 runs its own `check`
yarn workspace web-client build  # dist/
```

## Structure

- `src/lib/`: plain TypeScript, tested with Vitest: `api.ts` (the three calls; every failure is a result, never an exception), `format.ts` (what the pages show), `api-types.ts` (the documented responses), `download.ts` (the CSV download).
- `src/app.svelte` and `src/components/`: the pages, the status bar and the drop area (kebab-case file names); they only display. A file dropped outside a drop area is ignored rather than opened by the browser; dropped files that are not CSV are counted and reported.
- Files are named by their position, never by name: statement names start with account numbers.
- `nginx.conf` and `Dockerfile`: in Docker, nginx serves `dist/` on port 8080 (published on `127.0.0.1` only), proxies `/api` to the server with `Host` passed through, re-resolves the server's address every 10 s, accepts bodies up to 110 MB, waits up to 5 minutes, and sends a Content-Security-Policy that allows only the page's own files.
