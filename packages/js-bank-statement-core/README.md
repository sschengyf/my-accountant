# `js-bank-statement-core`

Shared code that the labeller and the categorizer must apply identically. Pure functions only: callers read files and pass text in.

## API

```ts
import { STATEMENT_PARSERS, isBank, Transaction } from 'js-bank-statement-core';

if (isBank(bank)) {
  const result = STATEMENT_PARSERS[bank](csvText);
  if (result.ok) result.transactions; // Transaction[]
  else result.error; // e.g. "Not a CSV file. Export the bank statement as CSV."
}
```

Also exported: `parseCsv` / `readRecords` / `formatCsv` (CSV), `amountToCents` and `daysBetween` (amounts and calendar dates), `formatCategory` / `normalizeCategory` / `parseCategoriesConfig` (categories), `merchantKey` / `payeeKey` / `accountDigits` (merchant key), `normalizeAccountNumber` / `statementAccountNumbers` (account numbers), `mergeByDay` (overlapping statements of one account, each day from one file) and `LABELLED_COLUMNS` / `formatLabelled` / `parseLabelled` / `labelledTransaction` / `labelledMerchantKey` (the labelled CSV the labeller writes and evaluation reads).

## Parsing rules

| Bank     | Header row                   | Date in file | Payee                                                  |
|----------|------------------------------|--------------|--------------------------------------------------------|
| ASB      | after the `Ledger Balance` line | `YYYY/MM/DD` | `Payee`                                                |
| ANZ      | first row                    | `DD/MM/YYYY` | `Code` for Visa purchases / refunds, otherwise `Details` |
| Kiwibank | first row                    | `YYYY-MM-DD` | `Other Party Name`, falling back to `Description`      |

- CSV is read with an RFC 4180 parser (quotes, commas inside quotes, `""` escapes, `\r\n`, BOM). Every field stays text; no type guessing.
- Every field is trimmed. `Date` is always `YYYY/MM/DD`; `Amount` is kept as written and must be readable by `amountToCents` (`-10.00`, `- 10.00`, `1,234.56`).
- Kiwibank's `Other Party Account Number` becomes `counterpartyAccount`.

## Categories and merchants

- `formatCategory`: `►` or `>` between levels becomes ` > `; extra spaces are removed.
- `normalizeCategory(category, aliases)`: formats, then maps an old label to its current one (one step, no chains).
- `parseCategoriesConfig(json)`: validates `config/categories.json` (`{ categories: [{ name, description? }], aliases: { old: current } }`): names unique, alias targets exist, no alias shadows a category.
- `payeeKey`: lower case, digits and `*#` removed, single spaces.
- `merchantKey`: the payee key, then the counterparty account's digits when the transaction has one (Kiwibank), so one payee name used for mortgage payments and for transfers gives different keys. `accountDigits` keeps only the digits of an account number, so dashes do not matter.
- `normalizeAccountNumber`: a whole account number for comparing, digits only with a 3-digit suffix starting with 0 cut to 2 (`-001` and `-01` match). Only for strings that are a whole account number, never free text. `statementAccountNumbers(text, fileName)` lists every account number a statement names: ASB's metadata line, Kiwibank's `Account number` column (fails when it holds more than one) and the start of the file name (ANZ and Kiwibank name exported files after the account).

## Commands

```sh
yarn workspace js-bank-statement-core build   # required before the labeller or categorizer run outside jest
yarn workspace js-bank-statement-core test
```
