# Server API

The HTTP interface of `packages/server`, the contract the web client (and any other client) is written against. The server listens on port 3001. In Docker it is not published on the host: the web client's nginx at http://localhost:8080 proxies `/api` to it. Without Docker (`yarn workspace server dev`) it is at http://127.0.0.1:3001.

Common rules:

- Responses are JSON unless stated. Errors are `{ "error": "<message>" }` with a 4xx or 5xx status.
- No response, error or log line contains file names, account numbers, payees or amounts: files are named by their position, accounts by their MoneyWiz name or directory slug.
- Every `/api` endpoint needs a local `Host` (`localhost`, `127.0.0.1` or `[::1]`, any port); otherwise `403`. This stops DNS rebinding. A proxy in front of the server must pass `Host` through unchanged.
- **Writing endpoints** (`/api/categorize`, `/api/history`) also need the header `X-Accountant-Client: 1` and, when the browser sends one, a local `Origin`. Otherwise: `403`. This stops other web pages in the browser from posting to the server.
- Multipart bodies that are malformed or over a limit: `400` with `{ "error": "Upload rejected: ..." }`.

## `GET /health`

`200`, body `OK` (text).

## `GET /api/status`

What the server runs with, the same as its startup log.

```json
{
  "status": [
    "accounts.json: loaded (19 accounts)",
    "categories.json: loaded (57 categories)",
    "history.json: loaded (11 accounts, 859 merchants)",
    "Ollama: qwen3.6:35b, second opinion"
  ],
  "ollama": { "model": "qwen3.6:35b", "reachable": true }
}
```

`ollama` is `null` when `OLLAMA_URL` and `OLLAMA_MODEL` are not set. `reachable` is whether Ollama answered just now (`GET /api/tags`, 2-second timeout); when it is `false`, uploads are classified by ONNX only. Lines for missing or invalid files say so (for example `history.json: missing`).

## `POST /api/categorize`

Bank statements to one MoneyWiz CSV. Writing endpoint.

- Body: multipart, field `files`, one or more statement CSVs under the names the banks gave them (ANZ statements name the account only in the file name). At most 20 files of 5 MB each.
- Every statement that is identified and parsed is saved to `DATA_DIR/raw/<account slug>/upload-<content hash>.csv` for the next history refresh. The same statement uploaded again is not saved twice. Not saved, with a warning: a statement that was not UTF-8, one whose account name does not start with its bank's name (the labeller could not find it), or one that cannot be written. The CSV is returned either way.
- With Ollama an upload can take up to about 3 minutes.

`200`:

```json
{
  "summary": {
    "files": [{ "account": "ANZ go", "rows": 9 }, { "error": "No account number found. ..." }],
    "sources": { "history": 14, "account-rule": 5, "onnx": 1, "review": 2 },
    "transfers": { "outgoing": 5, "paired": 4, "incomingReview": 0 },
    "leftOut": { "ANZ budget": 1 },
    "warnings": [],
    "hints": ["Import with the date format YYYY-MM-DD.", "..."],
    "saved": 6
  },
  "csv": "Account,Transfers,Description,Payee,Category,Date,Time,Amount,Currency\r\n..."
}
```

- `files`: one entry per uploaded file, in upload order: its account and row count, or why it was skipped.
- `sources`: rows written to the CSV by how they were decided (`bank-rule`, `account-rule`, `history`, `llm`, `onnx`, `review`).
- `leftOut`: incoming transfers not written (their outgoing side is written from the other account), by the account they came from.
- `warnings`: degraded parts, for example `Ollama not configured ...` or a missing `history.json`. `hints`: what to choose when importing.
- `saved`: statements newly saved to the data directory.
- `csv`: save it as a `.csv` file and import it into MoneyWiz (dates `YYYY-MM-DD`). Rows to check have `[Review] ...` in `Description`.

`400` `{ "error": "No file uploaded." }`, or `{ "error": "No statement could be processed.", "summary": { ... } }` when no file could be identified and parsed.

## `POST /api/history`

Refresh the history from a new MoneyWiz export. Writing endpoint.

- Body: multipart, field `ledger`, one MoneyWiz export of all accounts and all dates, with dates as `YYYY/MM/DD`. At most 20 MB.
- Steps: check `categories.json` and the export → label every account directory under `raw/` and build the history, in memory → only when all of it succeeded, copy the current `raw/moneywiz.csv` to `DATA_DIR/backups/ledger/moneywiz-<UTC time>Z.csv` (a suffix `-1`, `-2` when taken), write the new ledger, the labelled files and `history.json`. A failed refresh changes nothing. The categorizer reads the new history on the next upload.
- An account directory whose account is not in the ledger yet (a new account) is left out and listed with `"skipped"`.

`200`:

```json
{
  "ok": true,
  "accounts": [
    {
      "accountDir": "anz-go",
      "summary": {
        "statementFiles": 3, "statementRows": 940, "exact": 873, "near": 62, "ambiguous": 0,
        "unmatched": 5, "unmatchedInterest": 0, "transfers": 144, "ledgerRows": 940,
        "unusedLedgerRows": 5, "unlabelledLedgerRows": 1
      }
    }
  ],
  "history": {
    "before": { "accounts": 11, "merchants": 844, "rows": 4100 },
    "after": { "accounts": 11, "merchants": 859, "rows": 4164 }
  }
}
```

`before` is `null` when there was no readable `history.json`.

`400`, nothing changed:

```json
{ "ok": false, "reason": "invalid", "error": "ANZ go starts on 2026/08/28 in the ledger, on 2025/01/02 in the current one. Export all dates." }
```

The range check: every account with statements under `raw/` must be in the export and start no later than in the current ledger (`<account> is not in the ledger. Export all accounts.`). Other `invalid` errors: the file is not a MoneyWiz export, a date is not `YYYY/MM/DD` (the row number is given), there are no transactions, there are no statements under `raw/`, or `categories.json` is missing or invalid. An unreadable amount does not reject the file; it fails only its own account, if that account is labelled.

`422`, labelling or the history failed; nothing changed either:

```json
{
  "ok": false,
  "reason": "not-updated",
  "error": "Nothing changed: 1 account(s) could not be labelled.",
  "accounts": [{ "accountDir": "anz-go", "error": "Statement 2 of 3 (sorted by file name): ..." }]
}
```

The error is accounts that could not be labelled (listed in `accounts`, the others with their summary or `skipped`), no account in `raw/` being in the ledger, or categories missing from `categories.json` (`Nothing changed: Categories not in categories.json: ...`). Fix the cause and upload the ledger again.

## `POST /upload`

For the Slack bot until it is retired; not for new clients. In Docker the web client's nginx proxies it too, so the bot uses `CATEGORIZER_API_URL=http://localhost:8080`. Multipart field `files` (or `file`), as for `/api/categorize`, without the header check. Returns the CSV as `text/csv` with the summary as JSON in the `X-Categorize-Summary` header (at most 4 KB, `"truncated": true` when cut). Saves nothing.
