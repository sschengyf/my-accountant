# Categorizer pipeline

How the categorizer decides, for each bank statement row, whether it is a transfer, which category it has, or that you should review it. Code is in `packages/js-bank-statement-categorizer/src/`. This describes stage 2a: the pipeline is used by evaluation only; `/upload` still calls ONNX directly until stage 3.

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
  subgraph pipeline [Pipeline, per statement]
    stmt[Statement CSV + account] --> parse[core parser<br/>Payee, Memo, Tran Type,<br/>counterpartyAccount] --> classify[classifyTransactions]
  end
  accounts --> classify
  categories --> classify
  history --> classify
  models --> classify
  classify --> out[one result per row:<br/>category / transfer / review]
```

`refresh-history` runs the labeller and `build-history` in one command.

## Per transaction

Layers run in order; the first one that decides wins. Rows nobody decided go to the classifier together in one call.

```mermaid
flowchart TD
  tx[Transaction] --> rules{1. Account rules<br/>identifiers of other accounts<br/>found in this row?}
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
  tt -->|no| onnx{3. Classifier ONNX<br/>category valid and<br/>probability ≥ threshold?}
  onnx -->|yes| c3([Category, source onnx])
  onnx -->|below threshold| r5([Review: low-confidence])
  onnx -->|not in categories.json| r6([Review: invalid-category])
  onnx -->|model failed| r7([Review: classifier-failed])
```

Why this order:

- **Rules first**: they are your own knowledge (account numbers, fixed transfer texts) and exact, so they beat statistics.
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

## 3. Classifier

ONNX model per bank (`models/<bank>_transaction_classifier.onnx`), trained by `train-production` on all labelled spending rows of that bank. Input text is `Payee Memo Tran Type`, embedded with MiniLM. Stage 4 adds a local LLM behind the same `Classifier` interface.

## Results

Every row gets one result:

| Result   | Source                      | Carries                                          |
| -------- | --------------------------- | ------------------------------------------------ |
| category | `history` or `onnx`         | the category; for history, how many rows back it |
| transfer | `account-rule` or `history` | the other account                                |
| review   | `review`                    | the reason, and a suggested category or accounts |

How results become MoneyWiz CSV rows (`[Review]` descriptions, transfers in one direction only) is stage 2b and 3.

## When files are missing

Each file can be missing or invalid; the run continues with less and returns a warning (no content):

| Problem                               | Effect                                                 |
| ------------------------------------- | ------------------------------------------------------ |
| `accounts.json` missing or invalid    | rules skipped; history still looked up by account name |
| account not listed in `accounts.json` | rules and history skipped                              |
| `history.json` missing or invalid     | history skipped                                        |
| `categories.json` missing or invalid  | every category result goes to review (`no-categories`) |
| ONNX fails to load or run             | its rows go to review (`classifier-failed`)            |

The categorizer logs the state of the three files at startup.

## Thresholds and evaluation

Thresholds are constants in `pipeline/thresholds.ts` (history 0.6, ONNX 0.5, chosen on 2026-11-22), set from `eval-all`:

- **Time split**: train on rows up to a cutoff date, test on the last two months. History is built from the training rows only; rules use the real `accounts.json`; the full pipeline runs. Reports accuracy per source, review reasons and transfer errors, plus a sweep over history thresholds.
- **Merchant split**: 25% of merchant keys are held out entirely, to measure the classifier on merchants it has never seen. Includes a sweep over ONNX thresholds.
