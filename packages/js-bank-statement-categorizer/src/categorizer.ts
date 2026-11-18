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

const classifierSessions: Record<string, ort.InferenceSession> = {};
async function getClassifier(bank: string): Promise<ort.InferenceSession> {
  if (!classifierSessions[bank]) {
    classifierSessions[bank] = await ort.InferenceSession.create(
      path.join(__dirname, '../', 'models', `${bank}_transaction_classifier.onnx`),
    );
  }
  return classifierSessions[bank];
}

// Load Sentence Transformer model as a promise
const embedderPromise = pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');

export async function categorizeStatementData(
  data: Transaction[],
  bank: string,
): Promise<TransactionCategorized[]> {
  const requiredColumns = ['Payee', 'Memo', 'Tran Type'];
  if (!requiredColumns.every((col) => col in data[0])) {
    throw new Error('Missing required columns in data.');
  }

  const transactionContexts = data.map(
    (row) => `${row.Payee.trim()} ${row.Memo?.trim() || ''} ${row['Tran Type']?.trim() || ''}`,
  );

  const embedder = await embedderPromise;
  const embeddings = await embedder(transactionContexts, {
    pooling: 'mean',
    normalize: true,
  });

  // Convert embeddings to tensor for ONNX
  const inputTensor = new ort.Tensor(embeddings.type, embeddings.data, embeddings.dims);

  const classifier = await getClassifier(bank);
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
  const categorizedData = data.map((row, i) => ({
    ...row,
    'Predicted Category': labelData[i] || 'Uncategorized',
    Probability: maxProbabilities[i],
  }));

  return categorizedData;
}
