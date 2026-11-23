import type { Classification } from '../pipeline';
import { transferMetrics } from './transfer-metrics';

const uploaded = new Set(['Mock Everyday', 'Mock Savings']);
const transfer = (account: string): Classification => ({
  kind: 'transfer',
  account,
  source: 'account-rule',
});
const out = (classification: Classification, paired = false) => ({
  output: true as const,
  classification,
  ...(paired && { paired: true as const }),
});

describe('transferMetrics', () => {
  it('counts transfers between uploaded accounts against the ledger', () => {
    const metrics = transferMetrics(
      [
        {
          samples: [
            { Amount: '-50.00', Transfers: 'Mock Savings' },
            { Amount: '-20.00', Transfers: 'Mock Savings' },
            { Amount: '-30.00', Transfers: 'Mock Broker' },
          ],
          decisions: [
            out(transfer('Mock Savings'), true),
            out({ kind: 'category', category: 'Groceries', source: 'onnx' }),
            out(transfer('Mock Broker')),
          ],
        },
        {
          samples: [
            { Amount: '50.00', Transfers: 'Mock Everyday' },
            { Amount: '20.00', Transfers: 'Mock Everyday' },
            { Amount: '10.00', Transfers: 'Mock Everyday' },
            { Amount: '5.00', Transfers: '' },
          ],
          decisions: [
            { output: false, from: ['Mock Everyday'], paired: true },
            out({ kind: 'review', source: 'review', reason: 'possible-transfer' }),
            out({ kind: 'category', category: 'Income', source: 'onnx' }),
            { output: false, from: ['Mock Everyday'] },
          ],
        },
      ],
      uploaded,
    );
    expect(metrics).toEqual({
      outgoing: 2,
      outgoingRight: 1,
      paired: 1,
      incoming: 3,
      incomingReview: 1,
      incomingOutput: 1,
      leftOut: 2,
      leftOutTransfers: 1,
    });
  });
});
