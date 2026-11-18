import { formatReport } from './report';

describe('formatReport', () => {
  it('prints both splits per bank and account, and failed banks', () => {
    const text = formatReport({
      info: { cutoff: '2026/09/06', seed: 42, testShare: 0.25, merchants: 8, testMerchants: 2 },
      time: {
        asb: {
          ok: true,
          rows: 4,
          milliseconds: 20,
          accounts: {
            'Mock Account': {
              rows: 4,
              correct: 2,
              spendingRows: 3,
              spendingCorrect: 2,
              transferRows: 1,
              transfersRecognised: 0,
              transfersAsSpending: 1,
              spendingAsTransfer: 0,
              review: 0,
              sources: { onnx: 4 },
            },
          },
        },
        kiwibank: { ok: false, error: 'no model (training failed or was not run).' },
      },
      merchant: {
        asb: {
          ok: true,
          rows: 2,
          milliseconds: 10,
          accounts: { 'Mock Account': { rows: 2, answered: 2, correct: 1, review: 0 } },
        },
      },
    });
    expect(text).toContain('Time split: test rows after 2026/09/06');
    expect(text).toContain('asb: 4 test rows in 20 ms (5.0 ms/row)');
    expect(text).toMatch(/Mock Account\s+4\s+50\.0%\s+66\.7%\s+0\/1\s+1\s+0\s+0\s+onnx 4/);
    expect(text).toContain('kiwibank: failed: no model (training failed or was not run).');
    expect(text).toContain('Merchant split: 2 of 8 merchants in the test set (seed 42)');
    expect(text).toMatch(/Mock Account\s+2\s+50\.0%\s+0\.0%/);
  });
});
