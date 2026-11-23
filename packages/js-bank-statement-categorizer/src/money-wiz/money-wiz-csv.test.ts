import { parseCsv } from 'js-bank-statement-core';
import { formatMoneyWizCsv } from './money-wiz-csv';

const rowsOf = (csv: string) => {
  const parsed = parseCsv(csv);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.rows;
};

describe('formatMoneyWizCsv', () => {
  it('writes category, transfer and review rows, and skips left-out incoming transfers', () => {
    const csv = formatMoneyWizCsv([
      {
        account: 'Mock Everyday',
        transactions: [
          { Date: '2026/11/10', Payee: 'Mock Store', Amount: '-12.30' },
          { Date: '2026/11/11', Payee: 'To savings', Amount: '-50' },
          { Date: '2026/11/12', Payee: 'Mock, Ltd', Amount: '- 1,234.5' },
        ],
        decisions: [
          {
            output: true,
            classification: { kind: 'category', category: 'Groceries', source: 'history' },
          },
          {
            output: true,
            classification: { kind: 'transfer', account: 'Mock Savings', source: 'account-rule' },
          },
          {
            output: true,
            classification: { kind: 'review', source: 'review', reason: 'classifier-failed' },
          },
        ],
      },
      {
        account: 'Mock Savings',
        transactions: [
          { Date: '2026/11/11', Payee: 'From everyday', Amount: '50.00' },
          { Date: '2026/11/13', Payee: 'Mock Bank', Amount: '1.05' },
        ],
        decisions: [
          { output: false, from: ['Mock Everyday'], paired: true },
          {
            output: true,
            classification: { kind: 'category', category: 'Interest', source: 'bank-rule' },
          },
        ],
      },
    ]);
    expect(rowsOf(csv)).toEqual([
      [
        'Account',
        'Transfers',
        'Description',
        'Payee',
        'Category',
        'Date',
        'Time',
        'Amount',
        'Currency',
      ],
      [
        'Mock Everyday',
        '',
        '',
        'Mock Store',
        'Groceries',
        '2026-11-10',
        '9:00 AM',
        '-12.30',
        'NZD',
      ],
      [
        'Mock Everyday',
        'Mock Savings',
        '',
        'To savings',
        '',
        '2026-11-11',
        '9:00 AM',
        '-50.00',
        'NZD',
      ],
      [
        'Mock Everyday',
        '',
        '[Review] No suggestion',
        'Mock, Ltd',
        '',
        '2026-11-12',
        '9:00 AM',
        '-1234.50',
        'NZD',
      ],
      ['Mock Savings', '', '', 'Mock Bank', 'Interest', '2026-11-13', '9:00 AM', '1.05', 'NZD'],
    ]);
  });

  it('writes only the header for an empty batch', () => {
    expect(formatMoneyWizCsv([])).toBe(
      'Account,Transfers,Description,Payee,Category,Date,Time,Amount,Currency\n',
    );
  });
});
