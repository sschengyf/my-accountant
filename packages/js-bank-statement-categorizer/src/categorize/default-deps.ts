import { onnxClassifier } from '../classifiers';
import { configDirFrom, dataDirFrom, onnxModelPath } from '../files';
import { loadSources } from '../pipeline';
import type { CategorizeDeps } from './categorize-files';

// What /upload and the categorize command run with: config/ and history.json read once, and
// each bank's ONNX model from models/.
export const defaultDeps = (env: NodeJS.ProcessEnv): CategorizeDeps => ({
  sources: loadSources(configDirFrom(env.CONFIG_DIR), dataDirFrom(env.DATA_DIR)),
  classifierFor: (bank) => onnxClassifier(onnxModelPath(bank)),
});
