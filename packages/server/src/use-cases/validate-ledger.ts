import { accountSlug } from 'js-bank-statement-core';
import { InvalidLedgerRow, LedgerRow, parseLedger } from 'js-bank-statement-labeller';

export type Ledger = { rows: LedgerRow[]; invalidRows: InvalidLedgerRow[] };

export type LedgerCheck = { ok: true; ledger: Ledger } | { ok: false; error: string };

const earliestByAccount = (rows: LedgerRow[]) =>
  rows.reduce((earliest, { account, date }) => {
    const known = earliest.get(account);
    return known === undefined || date < known ? new Map(earliest).set(account, date) : earliest;
  }, new Map<string, string>());

// Checks an uploaded MoneyWiz export before anything is changed. The format: a wrong date
// format means the export settings were wrong, so the whole file is refused; an unreadable
// amount fails only its own account when it is labelled. The range: every account that has
// statements must be in the export and start no later than in the current ledger. An export of
// recent months, or of some accounts only, would match only those and shrink the history while
// the refresh still succeeded. Errors give row numbers, account names and dates only.
export function validateLedger(
  text: string,
  current: string | undefined,
  accountDirs: string[],
): LedgerCheck {
  const parsed = parseLedger(text);
  if (!parsed.ok) return parsed;
  const wrongDates = parsed.invalidRows.filter((row) => row.kind === 'date');
  if (wrongDates.length > 0) {
    const more = wrongDates.length > 1 ? ` (${wrongDates.length} rows)` : '';
    return {
      ok: false,
      error: `${wrongDates[0].error}${more} Export all accounts with dates as YYYY/MM/DD.`,
    };
  }
  if (parsed.rows.length === 0) return { ok: false, error: 'The ledger has no transactions.' };

  const previous = current === undefined ? undefined : parseLedger(current);
  if (previous?.ok) {
    const dirs = new Set(accountDirs);
    const from = earliestByAccount(parsed.rows);
    for (const [account, previousFrom] of earliestByAccount(previous.rows)) {
      if (!dirs.has(accountSlug(account))) continue;
      const accountFrom = from.get(account);
      if (accountFrom === undefined) {
        return { ok: false, error: `${account} is not in the ledger. Export all accounts.` };
      }
      if (accountFrom > previousFrom) {
        return {
          ok: false,
          error: `${account} starts on ${accountFrom} in the ledger, on ${previousFrom} in the current one. Export all dates.`,
        };
      }
    }
  }
  return { ok: true, ledger: { rows: parsed.rows, invalidRows: parsed.invalidRows } };
}
