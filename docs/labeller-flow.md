# Labeller flow

How `label-bank-statement` turns bank statements into labelled training data. Code is in `packages/js-bank-statement-labeller/src/`.

## Overview

```mermaid
flowchart TD
  start([label-bank-statement account-dirs...]) --> ledger[Read raw/moneywiz.csv once<br/>ledger/parse-ledger.ts]
  ledger -->|file missing or header unreadable| stop([Exit 1])
  ledger --> dirs[Account dirs: arguments, or every dir under raw/]
  dirs --> each{{For each account dir}}
  each --> label[labelAccount<br/>label-account.ts]
  label -->|ok| summary[Print counts<br/>output/summary.ts]
  label -->|error value or file error| err[Print dir: error<br/>no file names, payees or amounts]
  summary --> next[Next account]
  err --> next
  next --> exit([Exit 1 if any account failed])
```

## One account

```mermaid
flowchart TD
  dir[raw/anz-go/] --> bank{Prefix asb / anz / kiwibank?}
  bank -->|no| e1[Error]
  bank -->|yes| acct{Exactly one MoneyWiz account<br/>whose slug is the dir name?<br/>ANZ go → anz-go}
  acct -->|none or several| e2[Error]
  acct -->|yes| bad{Any unreadable ledger row<br/>for this account?}
  bad -->|yes| e3[Error: this account only]
  bad -->|no| read[Parse every .csv with the bank's parser<br/>statements/read-statements.ts]
  read -->|a file fails| e4[Error: Statement i of n]
  read --> merge[Merge overlapping files per day<br/>statements/merge-by-day.ts]
  merge --> match[Match against this account's ledger rows,<br/>leaving out balance adjustments<br/>matching/match-ledger.ts]
  match --> write[Write labelled/anz-go.csv atomically<br/>output/labelled-csv.ts, write-file-atomic.ts]
  write --> sum[Summary counts]
```

## Merging overlapping statements

Banks export whole days, so each day's rows are taken from one file and rows are never de-duplicated one by one (two identical coffees on the same day both stay). For each day, the file used is the one that covers the day and:

1. has the latest last date, then
2. has the most rows on that day, then
3. sorts first by name (code-unit order, the same on every machine).

```mermaid
gantt
  dateFormat YYYY-MM-DD
  axisFormat %Y-%m
  section Files
  file A (Jan to Dec)     :a, 2024-01-01, 2024-12-31
  file B (Jun to Sep)     :b, 2024-06-01, 2024-09-30
  section Merged
  every day from A (later last date) :m, 2024-01-01, 2024-12-31
```

## Matching

Each statement row is compared with the MoneyWiz rows of the same account. A ledger row is used at most once. Ledger rows with neither a category nor a transfer account (manual balance adjustments made instead of recording interest) are not labels and are left out, so an interest row never picks up an empty label.

```mermaid
flowchart TD
  row[Statement row] --> p1{Pass 1: unused ledger row<br/>with same date and same cents?}
  p1 -->|yes| exact[exact: copy Category and Transfers]
  p1 -->|no| cand[Pass 2: unused ledger rows<br/>with same cents within ±3 days]
  cand --> none{Any candidates?}
  none -->|no| unmatched[unmatched: both columns empty]
  none -->|yes| agree{Do all candidates have<br/>the same Category and Transfers?}
  agree -->|no| amb[ambiguous: both columns empty]
  agree -->|yes| assign[One-to-one assignment over all pending rows,<br/>closest date first, rows may move to their<br/>next candidate so more rows match]
  assign -->|got one| near[near: copy the label]
  assign -->|none left| unmatched
```

Why the assignment in pass 2: with rows R1 (candidates L1, L2) and R2 (candidate L1 only), taking each row's closest candidate in turn could give L1 to R1 and leave R2 empty. The assignment moves R1 to L2 so both match.

## Output

`data/labelled/<dir>.csv`, UTF-8 with BOM, one row per merged statement row:

| Column                               | From                                           |
| ------------------------------------ | ---------------------------------------------- |
| Date, Amount, Payee, Memo, Tran Type | the statement                                  |
| Account                              | the MoneyWiz account name                      |
| Category                             | the matched ledger row, levels joined with `>` |
| Transfers                            | the other account of a matched transfer        |
| Counterparty Account                 | the statement (Kiwibank only, else empty)      |

The printed summary per account:

```
anz-go: 391 statement rows from 1 file(s)
  exact 384, near 0, ambiguous 0, unmatched 7 (interest 0)
  transfers 36; ledger rows 400, unused 9; skipped without category 2
```

(Numbers here are made up.) `interest` is the part of `unmatched` whose Tran Type, Payee or Memo contains "interest". `ledger rows` counts the rows used for matching and `unused` those no statement row took, for example days after the statements end. `skipped without category` is the balance adjustments left out.
