import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import {
  Bank,
  CategoriesConfig,
  labelledMerchantKey,
  labelledTransaction,
  parseLabelled,
  Transaction,
} from 'js-bank-statement-core';
import { classifyBatch, Statement, uploadedAccounts } from '../batch';
import {
  Classifier,
  ClassifierPrediction,
  classifyWithOnnx,
  OllamaConfig,
  ollamaClassifier,
} from '../classifiers';
import { AccountsConfig } from '../config';
import { FileState } from '../files';
import { buildHistory } from '../history';
import {
  askClassifier,
  Classification,
  classifyContext,
  classifyTransactions,
  combineOpinions,
  fromClassifier,
  Layer3,
  review,
  PipelineSources,
  Thresholds,
  THRESHOLDS,
  TRANSFER_ONLY_TRAN_TYPES,
} from '../pipeline';
import { readLabelledFiles, Sample } from '../samples';
import { bankRuleCounts } from './bank-rule-counts';
import { SplitInfo } from './build-splits';
import { byAccount, MerchantMetrics, merchantMetrics, Prediction, timeMetrics } from './metrics';
import { evalDir, modelFile, splitInfoPath, testFile, trainFile } from './paths';
import { BankResult, EvalReport } from './report';
import { HISTORY_SWEEP, ONNX_SWEEP, SweepRow, sweepRow } from './sweep';
import { TransferMetrics, transferMetrics } from './transfer-metrics';
import { splitBanks } from './train';

export type EvalInputs = {
  categories: CategoriesConfig;
  accounts: FileState<AccountsConfig>;
  ollama?: OllamaConfig; // undefined: Ollama is not evaluated
};

// Evaluation measures accuracy over every merchant, so Ollama has no upload deadline here.
const withoutDeadline = (config: OllamaConfig): OllamaConfig => ({
  ...config,
  deadlineMs: Number.MAX_SAFE_INTEGER,
});

const notesOf = (accounts: FileState<AccountsConfig>, account: string) =>
  accounts.status === 'loaded'
    ? accounts.value.accounts.find((a) => a.moneyWizName === account)?.notes
    : undefined;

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
    name: 'onnx',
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
  layer3: Layer3,
  thresholds: Thresholds,
): Promise<{ predictions: Prediction[]; warnings: string[] }> {
  const predictions: Prediction[] = new Array(samples.length);
  const warnings = new Set<string>();
  for (const [account, indexes] of byStatement(samples)) {
    const result = await classifyTransactions(
      indexes.map((i) => transactions[i]),
      { account, bank },
      sources,
      layer3,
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

type BankEval<M> = {
  result: BankResult<M>;
  sweep: SweepRow[];
  run?: TimeRun;
  ollama?: BankResult<M>; // time split: with the second opinion; merchant split: Ollama alone
  combined?: BankResult<M>; // merchant split: ONNX and Ollama combined (plan C)
};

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
    runPipeline(test.rows, transactions, bank, sources, { classifier }, thresholds);

  const main = await run(THRESHOLDS);
  const sweep: SweepRow[] = [];
  for (const history of HISTORY_SWEEP) {
    const { predictions } = await run({ ...THRESHOLDS, history });
    sweep.push(sweepRow(history, test.rows, predictions, 'history'));
  }
  const transferOnly = (s: Sample) => TRANSFER_ONLY_TRAN_TYPES[bank].includes(s['Tran Type']);
  const metric = timeMetrics(transferOnly);
  let ollama: BankResult<ReturnType<typeof metric>> | undefined;
  if (inputs.ollama) {
    // The same ONNX predictions with Ollama's second opinion, as an upload runs; timed as a whole.
    const layer3 = { classifier, secondOpinion: ollamaClassifier(withoutDeadline(inputs.ollama)) };
    const start = performance.now();
    const withOllama = await runPipeline(
      test.rows,
      transactions,
      bank,
      sources,
      layer3,
      THRESHOLDS,
    );
    ollama = {
      ok: true,
      accounts: byAccount(test.rows, withOllama.predictions, metric),
      rows: test.rows.length,
      milliseconds: performance.now() - start,
      warnings: withOllama.warnings,
    };
  }
  return {
    result: {
      ok: true,
      accounts: byAccount(test.rows, main.predictions, metric),
      rows: test.rows.length,
      milliseconds: onnx.milliseconds,
      warnings: main.warnings,
    },
    sweep,
    ollama,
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
    ...(inputs.ollama &&
      (await merchantOllama(root, bank, test.rows, onnx.predictions, inputs, inputs.ollama))),
  };
}

// Ollama on the merchant split, asked about every row, account by account as an upload asks it,
// with examples from history built on the training merchants only. Its answers are scored alone
// (rows without an answer go to review) and combined with ONNX (plan C).
async function merchantOllama(
  root: string,
  bank: Bank,
  test: Sample[],
  onnx: ClassifierPrediction[],
  inputs: EvalInputs,
  config: OllamaConfig,
): Promise<{ ollama: BankResult<MerchantMetrics>; combined: BankResult<MerchantMetrics> }> {
  const train = readRows(
    path.join(root, trainFile('merchant', bank)),
    'no train.csv. Run the split step again.',
  );
  if (!train.ok) return { ollama: train, combined: train };
  const history = buildHistory(train.rows);
  const transactions = test.map(labelledTransaction);
  const classifier = ollamaClassifier(withoutDeadline(config));
  const answers: (ClassifierPrediction | undefined)[] = new Array(test.length);
  const warnings: string[] = [];
  const start = performance.now();
  for (const [account, indexes] of byStatement(test)) {
    const context = classifyContext(
      { account, history, categories: inputs.categories },
      notesOf(inputs.accounts, account),
    );
    const result = await askClassifier(
      classifier,
      indexes.map((i) => transactions[i]),
      context,
    );
    warnings.push(...result.warnings);
    indexes.forEach((index, n) => (answers[index] = result.predictions[n]));
  }
  const milliseconds = performance.now() - start;
  const alone: Classification[] = answers.map((answer) =>
    answer
      ? fromClassifier(answer, inputs.categories, THRESHOLDS.onnx)
      : review('classifier-failed'),
  );
  const combined = onnx.map((prediction, i) =>
    combineOpinions(prediction, answers[i], inputs.categories, THRESHOLDS.onnx),
  );
  const result = (predictions: Classification[]): BankResult<MerchantMetrics> => ({
    ok: true,
    accounts: byAccount(test, predictions, merchantMetrics),
    rows: test.length,
    milliseconds,
    requests: new Set(test.map((s) => `${s.Account}\u0000${labelledMerchantKey(s)}`)).size,
    warnings,
  });
  return { ollama: result(alone), combined: result(combined) };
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
  const { decisions } = await classifyBatch(batch, sources, () => ({ classifier }));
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
  const ollama: EvalReport['ollama'] = inputs.ollama && {
    model: inputs.ollama.model,
    merchant: {},
    combined: {},
    time: {},
  };
  for (const { split, bank } of splitBanks(dataDir)) {
    if (split === 'time') {
      const evaluated = await evaluateTime(root, bank, inputs);
      report.time[bank] = evaluated.result;
      report.sweep.history[bank] = evaluated.sweep;
      if (evaluated.run) runs.push(evaluated.run);
      if (ollama && evaluated.ollama) ollama.time[bank] = evaluated.ollama;
    } else {
      const evaluated = await evaluateMerchant(root, bank, inputs);
      report.merchant[bank] = evaluated.result;
      report.sweep.onnx[bank] = evaluated.sweep;
      if (ollama && evaluated.ollama) ollama.merchant[bank] = evaluated.ollama;
      if (ollama && evaluated.combined) ollama.combined[bank] = evaluated.combined;
    }
  }
  if (ollama) report.ollama = ollama;
  if (runs.length > 0) report.transfers = await evaluateTransfers(runs, inputs);
  const labelled = readLabelledFiles(dataDir);
  report.bankRule = labelled.ok
    ? bankRuleCounts(labelled.files.flatMap((file) => file.rows))
    : { error: labelled.error };
  return report;
}
