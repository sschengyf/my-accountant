import * as fs from 'fs';
import * as path from 'path';
import * as ort from 'onnxruntime-node';
import { pipeline, env } from '@xenova/transformers';
import { Transaction } from 'js-bank-statement-core';
import { maxProbabilityPerRow } from './probabilities';
import { TransactionCategorized } from './types';

if (process.env.TRANSFORMERS_CACHE) {
  env.cacheDir = process.env.TRANSFORMERS_CACHE;
}

const classifierSessions: Record<string, Promise<ort.InferenceSession>> = {};
function getClassifier(modelPath: string): Promise<ort.InferenceSession> {
  // A failed load is not cached, so a model added later is picked up.
  classifierSessions[modelPath] ??= ort.InferenceSession.create(modelPath).catch((error) => {
    delete classifierSessions[modelPath];
    throw error;
  });
  return classifierSessions[modelPath];
}

export const modelPathFor = (bank: string) =>
  path.join(__dirname, '../', 'models', `${bank}_transaction_classifier.onnx`);

// Load Sentence Transformer model as a promise
const embedderPromise = pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');

export type OnnxPrediction = { category: string; probability: number };

// Text the models are trained on (train.py builds the same string).
const transactionContext = (row: Transaction) =>
  `${row.Payee.trim()} ${row.Memo?.trim() || ''} ${row['Tran Type']?.trim() || ''}`;

// Runs the ONNX classifier at `modelPath` on each transaction.
export async function classifyWithOnnx(
  data: Transaction[],
  modelPath: string,
): Promise<OnnxPrediction[]> {
  if (data.length === 0) return [];
  const embedder = await embedderPromise;
  const embeddings = await embedder(data.map(transactionContext), {
    pooling: 'mean',
    normalize: true,
  });

  // Convert embeddings to tensor for ONNX
  const inputTensor = new ort.Tensor(embeddings.type, embeddings.data, embeddings.dims);

  const classifier = await getClassifier(modelPath);
  const result = await classifier.run({
    float_input: inputTensor,
  });

  const {
    label: { cpuData: labelData },
    probabilities: {
      cpuData: probabilitiesData,
      dims: [_numTransactions, numCategories],
    },
  } = result;

  const maxProbabilities = maxProbabilityPerRow(probabilitiesData, numCategories);
  return data.map((_, i) => ({
    category: labelData[i] || 'Uncategorized',
    probability: maxProbabilities[i],
  }));
}

export async function categorizeStatementData(
  data: Transaction[],
  bank: string,
): Promise<TransactionCategorized[]> {
  const requiredColumns = ['Payee', 'Memo', 'Tran Type'];
  if (!requiredColumns.every((col) => col in data[0])) {
    throw new Error('Missing required columns in data.');
  }

  const predictions = await classifyWithOnnx(data, modelPathFor(bank));
  return data.map((row, i) => ({
    ...row,
    'Predicted Category': predictions[i].category,
    Probability: predictions[i].probability,
  }));
}
