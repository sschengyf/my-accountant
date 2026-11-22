import * as path from 'path';
import { Transaction } from 'js-bank-statement-core';
import { classifyWithOnnx } from './classifiers';
import { modelsDir } from './files';
import { TransactionCategorized } from './types';

export const modelPathFor = (bank: string) =>
  path.join(modelsDir, `${bank}_transaction_classifier.onnx`);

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
