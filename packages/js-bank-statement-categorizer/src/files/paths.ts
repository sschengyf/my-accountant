import path from 'path';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

// A path given on the command line: relative paths are from the repo root.
export const fromRepoRoot = (file: string) => path.resolve(REPO_ROOT, file);

export const dataDirFrom = (dataDirEnv: string | undefined) =>
  dataDirEnv ? path.resolve(dataDirEnv) : path.join(REPO_ROOT, 'data');

export const configDirFrom = (configDirEnv: string | undefined) =>
  configDirEnv ? path.resolve(configDirEnv) : path.join(REPO_ROOT, 'config');

export const modellerDir = path.join(REPO_ROOT, 'packages', 'transaction-modeller');
export const modelsDir = path.resolve(__dirname, '..', '..', 'models');
// Where categorizing reads the models from: MODELS_DIR (a mounted folder in Docker) or models/.
export const modelsDirFrom = (modelsDirEnv: string | undefined) =>
  modelsDirEnv ? path.resolve(modelsDirEnv) : modelsDir;
// Files exchanged with the user; gitignored, never read by the service.
export const agentContextDir = path.join(REPO_ROOT, 'agent-context');

// A bank's ONNX model, as train.py writes it; categorizing reads it from MODELS_DIR.
export const onnxModelName = (bank: string) => `${bank}_transaction_classifier.onnx`;
export const onnxModelPath = (bank: string, dir = modelsDir) => path.join(dir, onnxModelName(bank));

export const categoriesPath = (configDir: string) => path.join(configDir, 'categories.json');
export const accountsPath = (configDir: string) => path.join(configDir, 'accounts.json');
export const labelledDir = (dataDir: string) => path.join(dataDir, 'labelled');
export const historyPath = (dataDir: string) => path.join(dataDir, 'history.json');
