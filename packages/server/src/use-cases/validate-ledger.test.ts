import { ledger } from '../../test/fixtures';
import { validateLedger } from './validate-ledger';

const current = ledger(
  ['ANZ Mock', 'Groceries', '2026/01/05', '-1.00'],
  ['Investnow', 'Investments', '2026/03/01', '-1.00'],
);
const dirs = ['anz-mock'];

describe('validateLedger', () => {
  it('accepts an export in which every labelled account starts no later than before', () => {
    const result = validateLedger(
      ledger(
        ['ANZ Mock', 'Groceries', '2026/01/02', '-1.00'],
        ['ANZ Mock', 'Groceries', '2026/11/20', '-2.00'],
      ),
      current,
      dirs,
    );
    expect(result.ok && result.ledger.rows).toHaveLength(2);
  });

  it('accepts the first ledger without comparing dates', () => {
    expect(validateLedger(current, undefined, dirs).ok).toBe(true);
  });

  it('rejects an export of recent months only', () => {
    expect(
      validateLedger(ledger(['ANZ Mock', 'Groceries', '2026/09/01', '-1.00']), current, dirs),
    ).toEqual({
      ok: false,
      error:
        'ANZ Mock starts on 2026/09/01 in the ledger, on 2026/01/05 in the current one. Export all dates.',
    });
  });

  it('rejects an export that leaves out a labelled account', () => {
    expect(
      validateLedger(ledger(['Other', 'Groceries', '2026/01/01', '-1.00']), current, dirs),
    ).toEqual({ ok: false, error: 'ANZ Mock is not in the ledger. Export all accounts.' });
  });

  it('does not compare accounts without statements', () => {
    const result = validateLedger(
      ledger(['ANZ Mock', 'Groceries', '2026/01/05', '-1.00']),
      current,
      dirs,
    );
    expect(result.ok).toBe(true);
  });

  it('rejects dates that are not YYYY/MM/DD, naming the row only', () => {
    const result = validateLedger(
      ledger(
        ['ANZ Mock', 'Groceries', '05/01/2026', '-1.00'],
        ['ANZ Mock', 'A', '06/01/2026', '-1.00'],
      ),
      current,
      dirs,
    );
    expect(result).toEqual({
      ok: false,
      error:
        'MoneyWiz export row 1: date is not YYYY/MM/DD. (2 rows) Export all accounts with dates as YYYY/MM/DD.',
    });
  });

  it('passes an unreadable amount on, so only its own account fails when labelled', () => {
    const result = validateLedger(
      ledger(
        ['ANZ Mock', 'Groceries', '2026/01/05', '-1.00'],
        ['Investnow', 'Investments', '2026/02/01', 'n/a'],
      ),
      current,
      dirs,
    );
    expect(result.ok && result.ledger.invalidRows).toEqual([
      {
        account: 'Investnow',
        kind: 'amount',
        error: 'MoneyWiz export row 2: unrecognised amount.',
      },
    ]);
  });

  it('rejects a file that is not a MoneyWiz export, or has no transactions', () => {
    expect(validateLedger('a,b\n1,2', undefined, dirs).ok).toBe(false);
    expect(validateLedger(ledger(), undefined, dirs)).toEqual({
      ok: false,
      error: 'The ledger has no transactions.',
    });
  });
});
