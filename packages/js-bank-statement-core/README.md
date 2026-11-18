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

Also exported: `parseCsv` / `readRecords` / `formatCsv` (CSV), `amountToCents` and `daysBetween` (amounts and calendar dates), `formatCategory` / `normalizeCategory` / `parseCategoriesConfig` (categories), `payeeKey` (merchant key) and `LABELLED_COLUMNS` / `formatLabelled` / `parseLabelled` (the labelled CSV the labeller writes and evaluation reads).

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

## Commands

```sh
yarn workspace js-bank-statement-core build   # required before the labeller or categorizer run outside jest
yarn workspace js-bank-statement-core test
```
