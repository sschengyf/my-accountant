# `web-client`

The local web UI: drop bank statements to get one CSV for MoneyWiz, and upload a MoneyWiz export to update the history. Changing categories and confirming transactions happen in MoneyWiz; this page never edits single rows. It talks to the server only through [`docs/server-api.md`](../../docs/server-api.md).

Svelte 5 (runes), Vite, Pico.css; no SvelteKit (the server is `packages/server`) and no UI component library.

## Use

```sh
docker compose up -d     # from the repo root, then open http://localhost:8080
```

1. **Categorize**: drop or choose the statements (CSV, under the names the banks gave them), press Categorize, download the CSV and import it into MoneyWiz with the date format `YYYY-MM-DD`. Rows to check have `[Review]` in the description.
2. **Update history**: after fixing and confirming in MoneyWiz, export all accounts and all dates with dates as `YYYY/MM/DD`, drop the file and press Update history.

The header shows whether the server is reachable, whether Ollama answers and whether the config and history files loaded (refresh to check again, Details for the full lines). A result starts with its numbers and the download; while a request runs, the elapsed time is shown. Switching pages keeps a running request and its result.

**Open it like an app**: in Safari, File → Add to Dock (Chrome: Cast, save and share → Install page as app). Docker Desktop and its containers start at login, so the Dock icon is all it takes.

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
- `src/app.svelte` and `src/components/`: the pages, the status bar, the drop area, the number cards and the icons (kebab-case file names); they only display. `src/app.css` holds what they share on top of Pico: the page width, the tone colours (ok, warn, problem, muted) for light and dark, alerts and tables. No inline `style` attributes: the Content-Security-Policy would block them. A file dropped outside a drop area is ignored rather than opened by the browser; dropped files that are not CSV are counted and reported.
- Files are named by their position, never by name: statement names start with account numbers.
- `public/`: the icon (`icon.svg`, and `apple-touch-icon.png` rendered from it at 180 px) and `manifest.webmanifest`, for the browser tab and "Add to Dock".
- `nginx.conf` and `Dockerfile`: in Docker, nginx serves `dist/` on port 8080 (published on `127.0.0.1` only), proxies `/api` to the server with `Host` passed through, re-resolves the server's address every 10 s, accepts bodies up to 110 MB, waits up to 5 minutes, and sends a Content-Security-Policy that allows only the page's own files.
