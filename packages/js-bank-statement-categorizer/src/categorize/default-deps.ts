import { Bank } from 'js-bank-statement-core';
import { ollamaClassifier, ollamaConfig, onnxClassifier, pingOllama } from '../classifiers';
import { configDirFrom, dataDirFrom, modelsDirFrom, onnxModelPath } from '../files';
import { Layer3, loadSources, sourceStatus } from '../pipeline';
import type { CategorizeDeps } from './categorize-files';

export const OLLAMA_NOT_CONFIGURED = 'Ollama not configured (OLLAMA_URL, OLLAMA_MODEL): ONNX only.';

// What the server and the categorize command run with: config/ and history.json read for each
// upload, each bank's ONNX model from MODELS_DIR (default models/), and Ollama for a second opinion when OLLAMA_URL
// and OLLAMA_MODEL are set (one per upload, shared by its banks).
export function defaultDeps(env: NodeJS.ProcessEnv): CategorizeDeps & {
  status: () => string[];
  ollamaModel: string | undefined;
  ollamaReachable: () => Promise<boolean>;
} {
  const configDir = configDirFrom(env.CONFIG_DIR);
  const dataDir = dataDirFrom(env.DATA_DIR);
  const modelsDir = modelsDirFrom(env.MODELS_DIR);
  const ollama = ollamaConfig(env);
  return {
    loadSources: () => loadSources(configDir, dataDir),
    classifiersForUpload: () => {
      const secondOpinion = ollama && ollamaClassifier(ollama);
      return {
        layer3For: (bank: Bank): Layer3 => ({
          classifier: onnxClassifier(onnxModelPath(bank, modelsDir)),
          ...(secondOpinion && { secondOpinion }),
        }),
        warnings: secondOpinion ? [] : [OLLAMA_NOT_CONFIGURED],
      };
    },
    ollamaModel: ollama?.model,
    ollamaReachable: async () => (ollama ? pingOllama(ollama) : false),
    // For the startup log: counts and the model name only.
    status: () => [
      ...sourceStatus(loadSources(configDir, dataDir)),
      ollama ? `Ollama: ${ollama.model}, second opinion` : 'Ollama: not configured, ONNX only',
    ],
  };
}
