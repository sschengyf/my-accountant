import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import {
  Bank,
  CategoriesConfig,
  labelledTransaction,
  parseLabelled,
  Transaction,
} from 'js-bank-statement-core';
import { classifyBatch, Statement, uploadedAccounts } from '../batch';
import { Classifier, ClassifierPrediction, classifyWithOnnx } from '../classifiers';
import { AccountsConfig } from '../config';
import { FileState } from '../files';
import { buildHistory } from '../history';
import {
  classifyTransactions,
  fromClassifier,
  PipelineSources,
  Thresholds,
  THRESHOLDS,
  TRANSFER_ONLY_TRAN_TYPES,
} from '../pipeline';
import { readLabelledFiles, Sample } from '../samples';
import { bankRuleCounts } from './bank-rule-counts';
import { SplitInfo } from './build-splits';
import { byAccount, merchantMetrics, Prediction, timeMetrics } from './metrics';
import { evalDir, modelFile, splitInfoPath, testFile, trainFile } from './paths';
import { BankResult, EvalReport } from './report';
import { HISTORY_SWEEP, ONNX_SWEEP, SweepRow, sweepRow } from './sweep';
import { TransferMetrics, transferMetrics } from './transfer-metrics';
import { splitBanks } from './train';

export type EvalInputs = { categories: CategoriesConfig; accounts: FileState<AccountsConfig> };

type Failed = { ok: false; error: string };

const readRows = (file: string, missing: string): { ok: true; rows: Sample[] } | Failed => {
  if (!fs.existsSync(file)) return { ok: false, error: missing };
  const parsed = parseLabelled(fs.readFileSync(file, 'utf-8'));
  return parsed.ok ? parsed : { ok: false, error: `${parsed.error} Run the split step again.` };
};

// ONNX predictions for every row, timed after a warm-up so model loading is not counted.
async function timedOnnx(
  transactions: Transaction[],
  modelPath: string,
): Promise<{ ok: true; predictions: ClassifierPrediction[]; milliseconds: number } | Failed> {
  try {
    await classifyWithOnnx(transactions.slice(0, 1), modelPath);
    const start = performance.now();
    const predictions = await classifyWithOnnx(transactions, modelPath);
    return { ok: true, predictions, milliseconds: performance.now() - start };
  } catch (error) {
    return { ok: false, error: `inference failed: ${(error as Error).message}` };
  }
}

// Serves predictions computed once, so every threshold reuses the same ONNX run.
const cachedClassifier = (
  transactions: Transaction[],
  predictions: ClassifierPrediction[],
): Classifier => {
  const byTransaction = new Map(transactions.map((t, i) => [t, predictions[i]]));
  return {
    source: 'onnx',
    classify: async (batch) => ({ ok: true, predictions: batch.map((t) => byTransaction.get(t)!) }),
  };
};

// Test rows grouped as an upload would: one statement per account, accounts sorted, row indexes
// in order.
const byStatement = (samples: Sample[]): [string, number[]][] =>
  [...new Set(samples.map((s) => s.Account))]
    .sort()
    .map((account) => [account, samples.flatMap((s, i) => (s.Account === account ? [i] : []))]);

// Runs the pipeline account by account, as an upload would, and puts results back in row order.
async function runPipeline(
  samples: Sample[],
  transactions: Transaction[],
  bank: Bank,
  sources: PipelineSources,
  classifier: Classifier,
  thresholds: Thresholds,
): Promise<{ predictions: Prediction[]; warnings: string[] }> {
  const predictions: Prediction[] = new Array(samples.length);
  const warnings = new Set<string>();
  for (const [account, indexes] of byStatement(samples)) {
    const result = await classifyTransactions(
      indexes.map((i) => transactions[i]),
      { account, bank },
      sources,
      classifier,
      thresholds,
    );
    indexes.forEach((index, n) => (predictions[index] = result.classifications[n]));
    result.warnings.forEach((warning) => warnings.add(warning));
  }
  return { predictions, warnings: [...warnings] };
}

// One bank's time-split test rows with their ONNX predictions, kept for the transfer run.
type TimeRun = {
  bank: Bank;
  train: Sample[];
  test: Sample[];
  transactions: Transaction[];
  predictions: ClassifierPrediction[];
};

type BankEval<M> = { result: BankResult<M>; sweep: SweepRow[]; run?: TimeRun };

const failed = <M>(error: string): BankEval<M> => ({ result: { ok: false, error }, sweep: [] });

// Time split: the whole pipeline, with history built from the training rows only.
async function evaluateTime(
  root: string,
  bank: Bank,
  inputs: EvalInputs,
): Promise<BankEval<ReturnType<ReturnType<typeof timeMetrics>>>> {
  const model = path.join(root, modelFile('time', bank));
  if (!fs.existsSync(model)) return failed('no model (training failed or was not run).');
  const train = readRows(
    path.join(root, trainFile('time', bank)),
    'no train.csv. Run the split step again.',
  );
  if (!train.ok) return failed(train.error);
  const test = readRows(
    path.join(root, testFile('time', bank)),
    'no test.csv. Run the split step again.',
  );
  if (!test.ok) return failed(test.error);

  const transactions = test.rows.map(labelledTransaction);
  const onnx = await timedOnnx(transactions, model);
  if (!onnx.ok) return failed(onnx.error);
  const classifier = cachedClassifier(transactions, onnx.predictions);
  const sources: PipelineSources = {
    accounts: inputs.accounts,
    categories: { status: 'loaded', value: inputs.categories },
    history: { status: 'loaded', value: buildHistory(train.rows) },
  };
  const run = (thresholds: Thresholds) =>
    runPipeline(test.rows, transactions, bank, sources, classifier, thresholds);

  const main = await run(THRESHOLDS);
  const sweep: SweepRow[] = [];
  for (const history of HISTORY_SWEEP) {
    const { predictions } = await run({ ...THRESHOLDS, history });
    sweep.push(sweepRow(history, test.rows, predictions, 'history'));
  }
  const transferOnly = (s: Sample) => TRANSFER_ONLY_TRAN_TYPES[bank].includes(s['Tran Type']);
  return {
    result: {
      ok: true,
      accounts: byAccount(test.rows, main.predictions, timeMetrics(transferOnly)),
      rows: test.rows.length,
      milliseconds: onnx.milliseconds,
      warnings: main.warnings,
    },
    sweep,
    run: {
      bank,
      train: train.rows,
      test: test.rows,
      transactions,
      predictions: onnx.predictions,
    },
  };
}

// Merchant split: the classifier layer alone, on merchants it never saw.
async function evaluateMerchant(
  root: string,
  bank: Bank,
  inputs: EvalInputs,
): Promise<BankEval<ReturnType<typeof merchantMetrics>>> {
  const model = path.join(root, modelFile('merchant', bank));
  if (!fs.existsSync(model)) return failed('no model (training failed or was not run).');
  const test = readRows(
    path.join(root, testFile('merchant', bank)),
    'no test.csv. Run the split step again.',
  );
  if (!test.ok) return failed(test.error);

  const onnx = await timedOnnx(test.rows.map(labelledTransaction), model);
  if (!onnx.ok) return failed(onnx.error);
  const at = (threshold: number) =>
    onnx.predictions.map((p) => fromClassifier(p, inputs.categories, threshold));
  return {
    result: {
      ok: true,
      accounts: byAccount(test.rows, at(THRESHOLDS.onnx), merchantMetrics),
      rows: test.rows.length,
      milliseconds: onnx.milliseconds,
      warnings: [],
    },
    sweep: ONNX_SWEEP.map((threshold) => sweepRow(threshold, test.rows, at(threshold), 'onnx')),
  };
}

// Every bank's time-split test rows as one batch, one statement per account, through the same
// batch step an upload uses: transfers between uploaded accounts, judged against the ledger.
async function evaluateTransfers(runs: TimeRun[], inputs: EvalInputs): Promise<TransferMetrics> {
  const statements = runs.flatMap((run) =>
    byStatement(run.test).map(([account, indexes]) => {
      return {
        samples: indexes.map((i) => run.test[i]),
        statement: {
          account,
          bank: run.bank,
          transactions: indexes.map((i) => run.transactions[i]),
        } satisfies Statement,
      };
    }),
  );
  const sources: PipelineSources = {
    accounts: inputs.accounts,
    categories: { status: 'loaded', value: inputs.categories },
    history: { status: 'loaded', value: buildHistory(runs.flatMap((run) => run.train)) },
  };
  const batch = statements.map((s) => s.statement);
  const classifier = cachedClassifier(
    runs.flatMap((run) => run.transactions),
    runs.flatMap((run) => run.predictions),
  );
  const { decisions } = await classifyBatch(batch, sources, () => classifier);
  return transferMetrics(
    statements.map((s, i) => ({ samples: s.samples, decisions: decisions[i] })),
    uploadedAccounts(sources) ?? new Set(),
  );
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
  inputs: EvalInputs,
): Promise<EvalReport | { error: string }> {
  const info = readSplitInfo(dataDir);
  if (!info) return { error: 'No valid data/eval/splits.json. Run the split step first.' };
  const root = evalDir(dataDir);
  const report: EvalReport = {
    info,
    thresholds: THRESHOLDS,
    time: {},
    merchant: {},
    sweep: { history: {}, onnx: {} },
  };
  const runs: TimeRun[] = [];
  for (const { split, bank } of splitBanks(dataDir)) {
    if (split === 'time') {
      const { result, sweep, run } = await evaluateTime(root, bank, inputs);
      report.time[bank] = result;
      report.sweep.history[bank] = sweep;
      if (run) runs.push(run);
    } else {
      const { result, sweep } = await evaluateMerchant(root, bank, inputs);
      report.merchant[bank] = result;
      report.sweep.onnx[bank] = sweep;
    }
  }
  if (runs.length > 0) report.transfers = await evaluateTransfers(runs, inputs);
  const labelled = readLabelledFiles(dataDir);
  report.bankRule = labelled.ok
    ? bankRuleCounts(labelled.files.flatMap((file) => file.rows))
    : { error: labelled.error };
  return report;
}
