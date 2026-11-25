import { formatReport } from './report';

describe('formatReport', () => {
  it('prints both splits per bank and account, failed banks, warnings and the sweeps', () => {
    const text = formatReport({
      info: { cutoff: '2026/09/06', seed: 42, testShare: 0.25, merchants: 8, testMerchants: 2 },
      thresholds: { history: 0.8, onnx: 0.5 },
      time: {
        asb: {
          ok: true,
          rows: 4,
          milliseconds: 20,
          warnings: ['accounts.json missing: account rules skipped.'],
          accounts: {
            'Mock Account': {
              rows: 4,
              correct: 2,
              spendingRows: 3,
              spendingCorrect: 2,
              transferRows: 1,
              transfersRecognised: 0,
              transfersWrongAccount: 0,
              transfersAsSpending: 1,
              transfersAsSpendingTransferOnly: 0,
              spendingAsTransfer: 0,
              review: 1,
              reviewReasons: { 'history-mixed': 1 },
              sources: {
                history: { rows: 2, correct: 2 },
                onnx: { rows: 1, correct: 0 },
                review: { rows: 1, correct: 0 },
              },
              historySingleRow: { rows: 1, correct: 1 },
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
          warnings: [],
          accounts: {
            'Mock Account': { rows: 2, answered: 2, correct: 1, review: 0, suggestionCorrect: 0 },
          },
        },
      },
      sweep: {
        history: {
          asb: [{ threshold: 0.8, rows: 4, answered: 2, correct: 2, review: 1, transferErrors: 0 }],
        },
        onnx: {
          asb: [{ threshold: 0.5, rows: 2, answered: 1, correct: 1, review: 1, transferErrors: 0 }],
        },
      },
    });
    expect(text).toContain('Thresholds: history 0.8, onnx 0.5');
    expect(text).toContain('asb: 4 test rows, ONNX 20 ms (5.0 ms/row)');
    expect(text).toContain('  warning: accounts.json missing: account rules skipped.');
    expect(text).toMatch(
      /Mock Account\s+4\s+50\.0%\s+66\.7%\s+0\/1\s+0\s+1 \(0 transfer-only type\)\s+0\s+1/,
    );
    expect(text).toContain('Mock Account: sources: history 2 (100.0%), onnx 1 (0.0%), review 1');
    expect(text).toContain('Mock Account: review: history-mixed 1');
    expect(text).toContain('Mock Account: history from a single row: 1 (100.0%)');
    expect(text).toContain('kiwibank: failed: no model (training failed or was not run).');
    expect(text).toContain('Merchant split: 2 of 8 merchants in the test set (seed 42)');
    expect(text).toMatch(/Mock Account\s+2\s+1\s+1\s+50\.0%\s+0 \(0\.0%\)\s+0\/0/);
    expect(text).toMatch(/0\.8 \*\s+2\/4 \(50\.0%\)\s+100\.0%\s+1\s+0/);
    expect(text).toMatch(/0\.5 \*\s+1\/2 \(50\.0%\)\s+100\.0%\s+1\s+0/);
  });

  it('prints the transfer report and the interest and tax rule counts', () => {
    const text = formatReport({
      info: { cutoff: '2026/09/06', seed: 42, testShare: 0.25, merchants: 0, testMerchants: 0 },
      thresholds: { history: 0.6, onnx: 0.5 },
      time: {},
      merchant: {},
      sweep: { history: {}, onnx: {} },
      transfers: {
        outgoing: 20,
        outgoingRight: 19,
        paired: 15,
        incoming: 18,
        incomingReview: 1,
        incomingOutput: 0,
        leftOut: 17,
        leftOutTransfers: 17,
      },
      bankRule: { hits: 3, byLabel: { '(not in the ledger)': 2, Taxes: 1 } },
    });
    expect(text).toContain(
      'outgoing: 19/20 output as a transfer to the right account (95.0%), 15 paired in the batch',
    );
    expect(text).toContain(
      'incoming: 18; 1 output as review, 0 output as a category or transfer (would be booked twice)',
    );
    expect(text).toContain('left out: 17, of which 17 are transfers in the ledger (0 lost income)');
    expect(text).toContain(
      'Interest and tax rule (all labelled rows): 3 hits; (not in the ledger) 2, Taxes 1',
    );
  });

  it('says why the interest and tax rule was not counted', () => {
    const text = formatReport({
      info: { cutoff: '2026/09/06', seed: 42, testShare: 0.25, merchants: 0, testMerchants: 0 },
      thresholds: { history: 0.6, onnx: 0.5 },
      time: {},
      merchant: {},
      sweep: { history: {}, onnx: {} },
      bankRule: { error: 'data/labelled not found. Run the labeller first.' },
    });
    expect(text).toContain(
      'Interest and tax rule: not counted: data/labelled not found. Run the labeller first.',
    );
    expect(text).toContain('Ollama: not evaluated (set OLLAMA_URL and OLLAMA_MODEL).');
  });

  it('prints Ollama on the merchant split with time per merchant, and on the time split', () => {
    const text = formatReport({
      info: { cutoff: '2026/09/06', seed: 42, testShare: 0.25, merchants: 8, testMerchants: 2 },
      thresholds: { history: 0.6, onnx: 0.5 },
      time: {},
      merchant: {},
      sweep: { history: {}, onnx: {} },
      ollama: {
        model: 'mock-model',
        merchant: {
          asb: {
            ok: true,
            rows: 6,
            milliseconds: 1500,
            requests: 3,
            warnings: ['Ollama gave 1 unreadable replies for Mock Account.'],
            accounts: {
              'Mock Account': { rows: 6, answered: 4, correct: 3, review: 2, suggestionCorrect: 0 },
            },
          },
        },
        combined: {
          asb: {
            ok: true,
            rows: 6,
            milliseconds: 1500,
            requests: 3,
            warnings: [],
            accounts: {
              'Mock Account': { rows: 6, answered: 3, correct: 3, review: 3, suggestionCorrect: 2 },
            },
          },
        },
        time: { anz: { ok: false, error: 'no model (training failed or was not run).' } },
      },
    });
    expect(text).toContain('Ollama mock-model alone, merchant split');
    expect(text).toContain('asb: 6 test rows, Ollama 1500 ms, 3 merchants (500.0 ms/merchant)');
    expect(text).toContain('  warning: Ollama gave 1 unreadable replies for Mock Account.');
    expect(text).toMatch(/Mock Account\s+6\s+3\s+1\s+75\.0%\s+2 \(33\.3%\)\s+0\/2/);
    expect(text).toContain('ONNX and Ollama combined, merchant split:');
    expect(text).toMatch(/Mock Account\s+6\s+3\s+0\s+100\.0%\s+3 \(50\.0%\)\s+2\/3/);
    expect(text).toContain('ONNX and Ollama combined, time split');
    expect(text).toContain('anz: failed: no model (training failed or was not run).');
  });
});
