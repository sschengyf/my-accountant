import { LabelledRow, labelledMerchantKey } from 'js-bank-statement-core';
import { Split } from './time-split';

export const MERCHANT_SEED = 42;
export const MERCHANT_TEST_SHARE = 0.25;

// Small seeded PRNG (mulberry32): the same seed gives the same split on every host.
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

type Keyed = Pick<LabelledRow, 'Payee' | 'Counterparty Account'>;

// Picks a share of merchants (merchant keys) for the test set.
export function testMerchants(
  samples: Keyed[],
  seed = MERCHANT_SEED,
  testShare = MERCHANT_TEST_SHARE,
): Set<string> {
  const keys = [...new Set(samples.map(labelledMerchantKey))].sort();
  return new Set(shuffled(keys, seededRandom(seed)).slice(0, Math.round(keys.length * testShare)));
}

// All rows of a test merchant go to the test set, so no merchant is in both sets.
export function splitByMerchant<T extends Keyed>(samples: T[], testKeys: Set<string>): Split<T> {
  const inTest = (sample: T) => testKeys.has(labelledMerchantKey(sample));
  return { train: samples.filter((sample) => !inTest(sample)), test: samples.filter(inTest) };
}
