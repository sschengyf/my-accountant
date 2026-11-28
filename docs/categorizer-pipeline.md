# Categorizer pipeline

How the categorizer decides, for each bank statement row, whether it is a transfer, which category it has, or that you should review it, and which rows are output at all. Code is in `packages/js-bank-statement-categorizer/src/`. The server (`POST /api/categorize`, `POST /upload`) and the `categorize` command run it through `src/categorize/`; evaluation runs the same pipeline and batch step.

## Data flow

Two parts: offline steps that build what the pipeline reads, and the pipeline itself.

```mermaid
flowchart LR
  subgraph offline [Offline, run by you]
    raw[data/raw/&lt;account&gt;/*.csv<br/>bank statements] --> labeller
    ledger[data/raw/moneywiz.csv<br/>MoneyWiz export] --> labeller
    labeller[label-bank-statement] --> labelled[data/labelled/&lt;account&gt;.csv<br/>rows + Category / Transfers]
    labelled --> bh[build-history]
    labelled --> tp[train-production]
    bh --> history[data/history.json]
    tp --> models[models/&lt;bank&gt;_transaction_classifier.onnx]
  end
  subgraph config [config/, edited by you]
    accounts[accounts.json<br/>accounts, notes, identifiers]
    categories[categories.json<br/>allowed categories, aliases]
  end
  subgraph pipeline [Batch: one or more statements]
    stmt[Statement CSVs] --> identify[identifyStatement<br/>account number → account, bank] --> parse[core parser<br/>Payee, Memo, Tran Type,<br/>counterpartyAccount] --> merge[mergeByDay<br/>files of one account] --> classify[classifyTransactions<br/>per statement] --> transfers[decideTransfers<br/>across the batch]
  end
  accounts --> classify
  categories --> classify
  history --> classify
  models --> classify
  transfers --> out[per row: output a category /<br/>transfer / review, or leave out] --> csv[MoneyWiz CSV<br/>+ X-Categorize-Summary]
```

`refresh-history` runs the labeller and `build-history` in one command.

## Per transaction

Layers run in order; the first one that decides wins. Rows nobody decided go to layer 3 together: one call to ONNX and, when configured, one to Ollama.

```mermaid
flowchart TD
  tx[Transaction] --> bank{0. Interest or<br/>withholding tax?}
  bank -->|yes| c0([Interest / Taxes, source bank-rule])
  bank -->|no| rules{1. Account rules<br/>identifiers of other accounts<br/>found in this row?}
  rules -->|exactly one account| t1([Transfer, source account-rule])
  rules -->|several accounts| r1([Review: rule-multiple-accounts])
  rules -->|none| hist{2. History<br/>this account + merchant key}
  hist -->|one transfer account ≥ threshold| hcheck{Seen at least twice<br/>and in accounts.json?}
  hcheck -->|yes| t2([Transfer, source history])
  hcheck -->|no| r8([Review: history-single-transfer /<br/>history-unknown-account])
  hist -->|one category ≥ threshold| ccheck{Tran Type only ever<br/>used by transfers?}
  ccheck -->|no| c2([Category, source history])
  ccheck -->|yes| r9([Review: possible-transfer<br/>suggests the category])
  hist -->|more than half transfers, different accounts| r2([Review: history-transfer-mixed])
  hist -->|seen, nothing reaches threshold| r3([Review: history-mixed<br/>suggests top category])
  hist -->|never seen| tt{Tran Type only ever<br/>used by transfers?}
  tt -->|yes| r4([Review: possible-transfer])
  tt -->|no| l3{3. ONNX and Ollama<br/>see the table in section 3}
  l3 -->|ONNX sure, LLM not confidently different| c3([Category, source onnx])
  l3 -->|ONNX unsure, LLM confident and the same| c4([Category, source llm])
  l3 -->|ONNX sure, LLM confidently different| r10([Review: classifiers-disagree<br/>suggests both])
  l3 -->|otherwise| r5([Review: low-confidence /<br/>invalid-category / classifier-failed])
```

Why this order:

- **Interest and tax first**: the banks write these rows themselves in a fixed format, so they are certain; the ledger never recorded them, so neither history nor the classifier knows them.
- **Rules next**: they are your own knowledge (account numbers, fixed transfer texts) and exact, so they beat statistics.
- **History second**: for merchants seen before, the past label in the same account is right about 93-100% of the time, far better than the model.
- **Transfer-only Tran Types before the classifier**: ONNX has no "transfer" class, so a transfer sent to it always comes back as spending. Better to ask you.
- **Review instead of guessing**: a wrong category silently enters MoneyWiz; a review row costs you one look.

## Merchant key

History is looked up by account and merchant key (core `merchantKey`):

```
payeeKey(Payee)                      "Mock Store 1234"  → "mock store"
  + digits of counterpartyAccount    Kiwibank only      → "mock bank 000000000000001"
```

- `payeeKey`: lower case, digits and `*#` removed, single spaces, so branch numbers and card references do not split one merchant.
- The counterparty account is added because one Kiwibank payee name covers both mortgage payments and transfers between your Kiwibank accounts. ASB and ANZ give no counterparty account, so their keys are the payee key alone.
- History is kept per account: the same merchant can be `Company cost` in the company account and `Dining/Eating Out` in a personal one.

## 0. Interest and withholding tax

`src/bank-rules/`: by Tran Type, which the three banks never share, so the bank is not needed.

| Row             | Tran Type                                                                                                       | Direction | Category   |
| --------------- | --------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| Interest        | `Credit Interest Paid` (ANZ), `INTEREST CREDIT` (Kiwibank), `INT` (ASB)                                         | in        | `Interest` |
| Withholding tax | `Withholding Tax` (ANZ), `IRD WITHHOLDING TAX` (Kiwibank), `DEBIT` with "interest" and "tax" in the payee (ASB) | out       | `Taxes`    |

A row in the wrong direction falls through to the next layers. The two categories are constants, checked against `categories.json` like any other result.

## 1. Account rules

`config/accounts.json` lists every MoneyWiz account. An account's `identifiers` describe it as the **other side** of a transfer, in either direction: what other accounts' statements show when money goes to or comes from it.

A row in account X is matched against the identifiers of every other account (X's own are skipped):

```mermaid
flowchart TD
  r[Row] --> cp{Counterparty account given<br/>and some identifier has<br/>exactly the same digits?}
  cp -->|yes| use[Use only those accounts<br/>text matches are ignored]
  cp -->|no| text{Identifier found in Payee or in Memo?<br/>case, spaces and dashes ignored,<br/>each field on its own}
  text --> res[Matched accounts]
  use --> res
  res -->|one| t([Transfer])
  res -->|several| rv([Review])
  res -->|none| next([Next layer: history])
```

- The counterparty account is compared only with identifiers that are an account number (digits, spaces and dashes only), as a whole number (`normalizeAccountNumber`: a leading 0 dropped from an 8-digit account part and a 3-digit suffix, so `-001` and `-01` match). Text is never normalised that way: in free text it is unclear where a number ends. When a statement writes a number with another suffix, add that form as a second identifier.
- The counterparty account (Kiwibank only) wins because it is an exact match, while text is a substring: money from an ASB sub-account arrives with the sub-account's number but the main account's holder name.
- Spaces and dashes are ignored because banks format account numbers differently: ASB's internal transfers write `12-3456- 1234567-00` (made-up digits) with an extra space.
- Text identifiers are substrings with spaces removed, so word boundaries do not count: `to savings` also matches `AUTO SAVINGS PLAN`. A match is a transfer outright, so keep text identifiers long and specific; account numbers are safest.
- On load, identifiers must be at least 4 characters without spaces and dashes, and no two accounts may share one (compared the same way); otherwise the whole file is invalid and rules are skipped.

## 2. History

`data/history.json` counts, per account and merchant key, how often each category and each transfer account was recorded:

```json
{
  "version": 1,
  "accounts": {
    "ANZ go": { "mock store": { "categories": { "Groceries": 41, "Dining": 1 }, "transfers": {} } }
  }
}
```

(Made-up numbers.) Shares are of all the merchant's rows, transfers and categories together:

```mermaid
flowchart TD
  e{Key in this account's history?} -->|no| miss[Not seen: next layer]
  e -->|yes| t{Top transfer account<br/>share ≥ threshold?}
  t -->|yes| tr[Transfer to that account]
  t -->|no| c{Top category<br/>share ≥ threshold?}
  c -->|yes| cat[That category, renormalised<br/>and checked against categories.json]
  c -->|no| tm{All transfers together<br/>more than half?}
  tm -->|yes| rtm[Review: transfer to which account?]
  tm -->|no| rm[Review: suggest top category with its share]
```

A merchant seen but mixed goes to review, not to the classifier: the classifier learned from the same rows and cannot tell either.

Transfers are held to more than categories, because a wrong transfer books money in another account: a transfer account seen only once goes to review, and so does one `accounts.json` does not list (for example renamed in MoneyWiz since the history was built; only checked when `accounts.json` loaded). A history category for a row whose Tran Type is transfer-only also goes to review: those types were only ever transfers in the data.

## 3. Classifier and second opinion

Two classifiers behind the `Classifier` interface (`src/classifiers/`) judge the rows together:

- **ONNX**, one model per bank (`models/<bank>_transaction_classifier.onnx`), trained by `train-production` on all labelled spending rows of that bank. Input text is `Payee Memo Tran Type`, embedded with MiniLM. Sure means the probability reaches the threshold.
- **Ollama** (`src/classifiers/ollama/`), when `OLLAMA_URL` and `OLLAMA_MODEL` are set. One request per account and merchant key in an upload, one at a time: the system prompt holds the categories with their `description`, the account's `notes` and up to 3 merchants per category from this account's history; the message is the transaction's payee without runs of 4 or more digits, memo without digits, Tran Type and amount (no account or card numbers, no dates). The model replies `{"category", "confident"}`; sure means `confident: true`. Rows without a merchant key are asked by their payee and memo. ONNX and Ollama are asked at the same time; Ollama is not asked without `categories.json`. Each request has a 30 s timeout and the whole upload a 3 min deadline from the first request (`OLLAMA_TIMEOUT_MS`, `OLLAMA_DEADLINE_MS`); after a connection failure or an HTTP error Ollama is not asked again in that upload.

Both answers are normalised and checked against `categories.json`; an invalid category counts as no answer. `combineOpinions` (`src/pipeline/layers.ts`) decides each row:

| ONNX            | LLM                                     | Result                                                                                          |
| --------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------- |
| sure            | no answer, unsure, or the same category | ONNX's category, source `onnx`                                                                  |
| sure            | confident, another category             | review `classifiers-disagree`, both suggested                                                   |
| unsure          | confident, the same category as ONNX    | that category, source `llm`                                                                     |
| unsure          | anything else                           | review `low-confidence`                                                                         |
| no valid answer | anything                                | review with ONNX's reason (`classifier-failed`, `invalid-category`), the LLM's answer suggested |

Without Ollama (not configured, unreachable, past the deadline) every row is ONNX's alone, and the summary has a warning. Why: on merchants the model never saw, the LLM alone was wrong more often than ONNX, mostly on your own conventions (company costs, mortgage categories), but it catches confident ONNX mistakes on merchants it knows (gyms, clothing brands). See PLAN.md, stage 4.

## Results

Every row gets one result:

| Result   | Source                                  | Carries                                          |
| -------- | --------------------------------------- | ------------------------------------------------ |
| category | `bank-rule`, `history`, `llm` or `onnx` | the category; for history, how many rows back it |
| transfer | `account-rule`, `history` or `pairing`  | the other account                                |
| review   | `review`                                | the reason, and a suggested category or accounts |

Which rows are output is below. In the MoneyWiz CSV (`src/money-wiz/`) a category fills `Category`, a transfer fills `Transfers` (outgoing side only), and a review row leaves both empty with a note in `Description`, so it can be found by searching `[Review]` in MoneyWiz:

| Review row                             | `Description`                                                                                                                                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A category suggested                   | `[Review] Suggested: <category> (history 72%)` (or `onnx 40%`, `llm`, `llm, unsure`); two suggestions as `Suggested: A (llm) / B (onnx 60%)`, one category from both as `Suggested: A (llm, unsure; onnx 40%)` |
| Outgoing, candidate accounts           | `[Review] Possible transfer -> A / B (change to transfer)`                                                                                                                                                     |
| Incoming, candidate accounts           | `[Review] Possible transfer from A / B (delete if imported from A / B)`                                                                                                                                        |
| Transfer-only Tran Type, no candidates | `[Review] Possible transfer (change to transfer)`, incoming `[Review] Possible transfer from another account (delete if imported from it)`; a past category follows as `; Suggested: ...`                      |
| Nothing to suggest                     | `[Review] No suggestion`                                                                                                                                                                                       |

## Which statement is which account

`src/statements/identifyStatement` reads every account number a statement names (core `statementAccountNumbers`): the ASB line `Bank ..; Branch ..; Account ..`, Kiwibank's `Account number` column (one value on every row, or the file fails) and the start of the file name (ANZ has the number only there, so upload ANZ files with the name the bank gave them). These are compared with the `accountNumber` of accounts that have a `bank`, as `normalizeAccountNumber`. Exactly one account must match; its `bank` picks the parser. A file that matches none or several is not processed; the error never quotes the number.

## Transfers across the batch

After every statement is classified, `src/transfers/decideTransfers` looks at the whole batch. MoneyWiz creates the other side of a transfer itself, and books it twice when the two sides have different dates, so **a transfer between two uploaded accounts is output on the outgoing side only**, whether or not the other side is in the same batch. Uploaded accounts are those with a `bank` in `accounts.json`. Without `accounts.json` they are unknown: no incoming row is left out, and incoming transfers go to review (`uploaded-accounts-unknown`).

```mermaid
flowchart TD
  row[Row] --> pair{Same-batch pair?<br/>other uploaded account, opposite amount,<br/>≤ 3 days, one side already points<br/>to the other's account}
  pair -->|outgoing side| po([Output as transfer to the other account])
  pair -->|incoming side| pi([Left out])
  pair -->|no| dir{Amount}
  dir -->|out| oo([Output as classified:<br/>transfer, review or category])
  dir -->|in| sure{Transfer, or rules hit,<br/>and every account named<br/>is uploaded?}
  sure -->|yes| li([Left out])
  sure -->|no| io([Output as classified:<br/>a transfer from a broker, review or income])
```

- Each row pairs once. Pairs 0 days apart are made first, then 1, 2 and 3 days, so an earlier outgoing row never takes the only partner of a later one; within a gap, outgoing rows go by date. Equal candidates in one account give the same result, and the earliest is taken; candidates in different accounts pair nothing, and each side falls back to the rules below.
- A decided transfer (not a review) only pairs with the account it names, so an exact counterparty or rule match is never replaced. A paired outgoing row that was a review or a category becomes a transfer to the other account, with source `pairing`.
- Leaving out an incoming row relies on the other account's outgoing row reaching MoneyWiz as a transfer (recognised, or changed by you from review). Stage 3 lists the rows left out, by account, in the processing summary.
- An incoming row in review stays in the output (for example a history transfer seen once), so a real income is never dropped silently: you delete it if the other side was imported.

## When files are missing

Each file can be missing or invalid; the run continues with less and returns a warning (no content):

| Problem                               | Effect                                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| `accounts.json` missing or invalid    | rules skipped; history still looked up by account name                                 |
| account not listed in `accounts.json` | rules and history skipped                                                              |
| `history.json` missing or invalid     | history skipped                                                                        |
| `categories.json` missing or invalid  | every category result goes to review (`no-categories`)                                 |
| ONNX fails to load or run             | its rows go to review (`classifier-failed`), with the LLM's suggestion when it has one |
| Ollama not configured, down or slow   | rows are ONNX's alone; a warning counts the merchants not asked                        |

The files are read for every upload, so changes apply to the next one. The categorizer logs their state, and whether Ollama is configured, at startup.

## Thresholds and evaluation

Thresholds are constants in `pipeline/thresholds.ts` (history 0.6, ONNX 0.5, chosen on 2026-11-22), set from `eval-all`:

- **Time split**: train on rows up to a cutoff date, test on the last two months. History is built from the training rows only; rules use the real `accounts.json`; the full pipeline runs. Reports accuracy per source, review reasons and transfer errors, plus a sweep over history thresholds. All banks' test rows then run as one batch for the transfer report.
- **Merchant split**: 25% of merchant keys are held out entirely, to measure the classifier on merchants it has never seen. Includes a sweep over ONNX thresholds. With `OLLAMA_URL` and `OLLAMA_MODEL` set, also Ollama alone and both combined (right, wrong, review, review rows with a right suggestion, time per merchant), and the time split once more with both combined.
