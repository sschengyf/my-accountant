import { identifyStatement } from './identify-statement';

const accounts = [
  { moneyWizName: 'Mock Company', bank: 'asb' as const, accountNumber: '12-3456-0000001-00' },
  { moneyWizName: 'Mock Everyday', bank: 'kiwibank' as const, accountNumber: '38-0000-0000002-00' },
  { moneyWizName: 'Mock Spending', bank: 'anz' as const, accountNumber: '01-0000-0000003-00' },
  { moneyWizName: 'Mock Broker', accountNumber: '02-0000-0000004-00' },
];

const ASB = [
  'Bank 12; Branch 3456; Account 0000001-00 (Mock Account)',
  'Ledger Balance : 100.00 as of 20260409',
  'Date,Unique Id,Tran Type,Cheque Number,Payee,Memo,Amount',
].join('\n');
const kiwibank = (account: string) =>
  `Account number,Effective Date,Amount\n${account},2026-04-01,-1.00`;
const ANZ = 'Date,Amount,Type,Details\n01/04/2026,-1.00,Eft-Pos,Mock Store';

describe('identifyStatement', () => {
  it('finds the account and its bank from the ASB header', () => {
    expect(identifyStatement(ASB, 'Export.csv', accounts)).toEqual({
      ok: true,
      account: 'Mock Company',
      bank: 'asb',
    });
  });

  it('finds a Kiwibank account from its column, with a 3-digit suffix', () => {
    expect(identifyStatement(kiwibank('38-0000-0000002-000'), 'x.csv', accounts)).toMatchObject({
      account: 'Mock Everyday',
      bank: 'kiwibank',
    });
  });

  it('finds an ANZ account from the original file name', () => {
    expect(
      identifyStatement(ANZ, '01-0000-0000003-00_Transactions_2026-04-01.csv', accounts),
    ).toMatchObject({ account: 'Mock Spending', bank: 'anz' });
  });

  it('asks for the original file name when there is no account number', () => {
    expect(identifyStatement(ANZ, 'anz.csv', accounts)).toEqual({
      ok: false,
      error: 'No account number found. For ANZ, upload the file with the name the bank gave it.',
    });
  });

  it('fails without quoting the number when no uploaded account has it', () => {
    const unknown = {
      ok: false,
      error: 'No uploaded account in accounts.json has this account number.',
    };
    expect(identifyStatement(ANZ, '09-0000-0000009-00_x.csv', accounts)).toEqual(unknown);
    // Accounts without a bank are transfer counterparties, never uploaded.
    expect(identifyStatement(ANZ, '02-0000-0000004-00_x.csv', accounts)).toEqual(unknown);
  });

  it('fails when the statement names two uploaded accounts', () => {
    expect(
      identifyStatement(kiwibank('38-0000-0000002-00'), '01-0000-0000003-00_x.csv', accounts),
    ).toEqual({
      ok: false,
      error: 'The statement names more than one account: Mock Everyday, Mock Spending.',
    });
  });

  it('passes on an inconsistent Kiwibank account column', () => {
    const text = `${kiwibank('38-0000-0000002-00')}\n38-0000-0000005-00,2026-04-02,-1.00`;
    expect(identifyStatement(text, 'x.csv', accounts)).toEqual({
      ok: false,
      error: 'The Account number column has more than one account.',
    });
  });
});
