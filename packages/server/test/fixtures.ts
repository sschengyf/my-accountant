// Made-up statements and ledgers. Never real data.

const ANZ_HEADER =
  'Type,Details,Particulars,Code,Reference,Amount,Date,ForeignCurrencyAmount,ConversionCharge';

// An ANZ statement: rows are `Type,Details,Particulars,Code,Reference,Amount,DD/MM/YYYY,,`.
export const anzStatement = (...rows: string[]) => [ANZ_HEADER, ...rows].join('\n');

const LEDGER_HEADER =
  'Name,Current balance,Account,Transfers,Description,Payee,Category,Date,Time,Amount,Currency';

// A MoneyWiz export: rows are [account, category, YYYY/MM/DD, amount].
export const ledger = (...rows: [string, string, string, string][]) =>
  [
    LEDGER_HEADER,
    ...rows.map(([account, category, date, amount]) =>
      ['', '', account, '', '', 'Mock Payee', category, date, '9:00 AM', amount, 'NZD'].join(','),
    ),
  ].join('\n');
