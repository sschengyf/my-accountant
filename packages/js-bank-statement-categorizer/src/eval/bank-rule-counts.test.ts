import { labelledRow } from '../../test/fixtures/labelled-row';
import { bankRuleCounts } from './bank-rule-counts';

describe('bankRuleCounts', () => {
  it('counts interest and tax hits by their ledger label', () => {
    expect(
      bankRuleCounts([
        labelledRow({ 'Tran Type': 'INT', Amount: '1.00', Category: '' }),
        labelledRow({ 'Tran Type': 'INT', Amount: '1.00', Category: 'Investments' }),
        labelledRow({ 'Tran Type': 'Withholding Tax', Amount: '-0.10', Category: '' }),
        labelledRow({ 'Tran Type': 'EFTPOS', Amount: '-1.00', Category: 'Groceries' }),
      ]),
    ).toEqual({ hits: 3, byLabel: { '(not in the ledger)': 2, Investments: 1 } });
  });
});
