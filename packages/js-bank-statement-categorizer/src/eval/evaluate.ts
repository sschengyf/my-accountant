import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import {
  CategoriesConfig,
  LabelledRow,
  normalizeCategory,
  parseLabelled,
  Transaction,
} from 'js-bank-statement-core';
import { classifyWithOnnx } from '../categorizer';
import { SplitInfo, SplitName } from './build-splits';
import { byAccount, merchantMetrics, Prediction, timeMetrics } from './metrics';
import { evalDir, modelFile, splitInfoPath, testFile } from './paths';
import { BankResult, EvalReport } from './report';
import { splitBanks } from './train';
import { Sample } from './sample';

const toTransaction = (row: LabelledRow): Transaction => ({
  Date: row.Date,
  'Tran Type': row['Tran Type'],
  Payee: row.Payee,
  Memo: row.Memo,
  Amount: row.Amount,
});

// The existing approach: ONNX only, with outputs fully normalised like every classifier's.
async function predictWithOnnx(
  rows: LabelledRow[],
  modelPath: string,
  aliases: Record<string, string>,
): Promise<{ predictions: Prediction[]; milliseconds: number }> {
  const transactions = rows.map(toTransaction);
  await classifyWithOnnx(transactions.slice(0, 1), modelPath); // load models before timing
  const start = performance.now();
  const results = await classifyWithOnnx(transactions, modelPath);
  const milliseconds = performance.now() - start;
  const predictions = results.map(
    (result): Prediction => ({
      kind: 'category',
      category: normalizeCategory(result.category, aliases),
      source: 'onnx',
    }),
  );
  return { predictions, milliseconds };
}

async function evaluateBank<M>(
  dataDir: string,
  split: SplitName,
  bank: string,
  aliases: Record<string, string>,
  metric: (samples: Sample[], predictions: Prediction[]) => M,
): Promise<BankResult<M>> {
  const root = evalDir(dataDir);
  const model = path.join(root, modelFile(split, bank));
  if (!fs.existsSync(model))
    return { ok: false, error: 'no model (training failed or was not run).' };
  const testPath = path.join(root, testFile(split, bank));
  if (!fs.existsSync(testPath))
    return { ok: false, error: 'no test.csv. Run the split step again.' };
  const test = parseLabelled(fs.readFileSync(testPath, 'utf-8'));
  if (!test.ok) return test;
  try {
    const { predictions, milliseconds } = await predictWithOnnx(test.rows, model, aliases);
    return {
      ok: true,
      accounts: byAccount(test.rows, predictions, metric),
      rows: test.rows.length,
      milliseconds,
    };
  } catch (error) {
    return { ok: false, error: `inference failed: ${(error as Error).message}` };
  }
}

function readSplitInfo(dataDir: string): SplitInfo | undefined {
  try {
    return JSON.parse(fs.readFileSync(splitInfoPath(dataDir), 'utf-8'));
  } catch {
    return undefined;
  }
}

export async function evaluateAll(
  dataDir: string,
  config: Pick<CategoriesConfig, 'aliases'>,
): Promise<EvalReport | { error: string }> {
  const info = readSplitInfo(dataDir);
  if (!info) return { error: 'No valid data/eval/splits.json. Run the split step first.' };
  const report: EvalReport = { info, time: {}, merchant: {} };
  for (const { split, bank } of splitBanks(dataDir)) {
    if (split === 'time') {
      report.time[bank] = await evaluateBank(dataDir, split, bank, config.aliases, timeMetrics);
    } else {
      report.merchant[bank] = await evaluateBank(
        dataDir,
        split,
        bank,
        config.aliases,
        merchantMetrics,
      );
    }
  }
  return report;
}
