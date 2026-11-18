import { CategoriesConfig, LabelledRow, payeeKey } from 'js-bank-statement-core';
import {
  MERCHANT_SEED,
  MERCHANT_TEST_SHARE,
  splitByMerchant,
  testMerchants,
} from './merchant-split';
import { isTransfer, Sample, toSamples } from './sample';
import { Split, splitAtCutoff, timeCutoff } from './time-split';

export type SplitName = 'time' | 'merchant';
export const SPLIT_NAMES: SplitName[] = ['time', 'merchant'];

export type BankFile = { bank: string; rows: LabelledRow[] };

// What evaluation reports alongside its numbers.
export type SplitInfo = {
  cutoff: string;
  seed: number;
  testShare: number;
  merchants: number;
  testMerchants: number;
};

export type BankSplit = Split<Sample> & { split: SplitName; bank: string };

export type SplitsResult =
  | { ok: true; info: SplitInfo; splits: BankSplit[] }
  | { ok: false; error: string };

// Both splits for every bank. The time cutoff and the test merchants are chosen over all banks
// together. The merchant split holds spending rows only: the classifier never sees transfers.
export function buildSplits(
  files: BankFile[],
  config: Pick<CategoriesConfig, 'categories' | 'aliases'>,
): SplitsResult {
  const byBank = new Map<string, Sample[]>();
  for (const file of files) {
    const result = toSamples(file.rows, config);
    if (!result.ok) return result;
    byBank.set(file.bank, [...(byBank.get(file.bank) ?? []), ...result.samples]);
  }
  const all = [...byBank.values()].flat();
  const cutoff = timeCutoff(all);
  const spending = (samples: Sample[]) => samples.filter((sample) => !isTransfer(sample));
  const merchantKeys = testMerchants(spending(all));
  const merchants = new Set(spending(all).map((sample) => payeeKey(sample.Payee))).size;

  const banks = [...byBank.keys()].sort();
  const splits = banks.flatMap((bank): BankSplit[] => [
    { split: 'time', bank, ...splitAtCutoff(byBank.get(bank)!, cutoff) },
    { split: 'merchant', bank, ...splitByMerchant(spending(byBank.get(bank)!), merchantKeys) },
  ]);
  return {
    ok: true,
    info: {
      cutoff,
      seed: MERCHANT_SEED,
      testShare: MERCHANT_TEST_SHARE,
      merchants,
      testMerchants: merchantKeys.size,
    },
    splits,
  };
}
