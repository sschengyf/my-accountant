import * as ort from 'onnxruntime-node';
import { pipeline, env } from '@xenova/transformers';
import { Transaction } from 'js-bank-statement-core';
import { Classifier, ClassifierPrediction } from '../classifier';
import { maxProbabilityPerRow } from './probabilities';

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

// The sentence embedder, loaded on first use (importing the categorizer stays cheap) and then
// kept. A failed load is not kept, so the next upload tries again.
const createEmbedder = () => pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
let embedderPromise: ReturnType<typeof createEmbedder> | undefined;
const loadEmbedder = () =>
  (embedderPromise ??= createEmbedder().catch((error) => {
    embedderPromise = undefined;
    throw error;
  }));

// Text the models are trained on (train.py builds the same string).
const transactionContext = (row: Transaction) =>
  `${row.Payee.trim()} ${row.Memo?.trim() || ''} ${row['Tran Type']?.trim() || ''}`;

// Runs the ONNX classifier at `modelPath` on each transaction.
export async function classifyWithOnnx(
  data: Transaction[],
  modelPath: string,
): Promise<Extract<ClassifierPrediction, { source: 'onnx' }>[]> {
  if (data.length === 0) return [];
  const embedder = await loadEmbedder();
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
    source: 'onnx' as const,
    category: labelData[i] || 'Uncategorized',
    probability: maxProbabilities[i],
  }));
}

// The ONNX model at `modelPath` behind the Classifier interface. A load or inference failure is
// returned as a value; its message is not passed on, since it may carry paths.
export const onnxClassifier = (modelPath: string): Classifier => ({
  name: 'onnx',
  classify: async (transactions) => {
    try {
      return { ok: true, predictions: await classifyWithOnnx(transactions, modelPath) };
    } catch {
      return { ok: false, error: 'ONNX inference failed' };
    }
  },
});
