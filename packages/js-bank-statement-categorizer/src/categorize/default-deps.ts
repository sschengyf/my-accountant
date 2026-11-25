import { Bank } from 'js-bank-statement-core';
import { ollamaClassifier, ollamaConfig, onnxClassifier } from '../classifiers';
import { configDirFrom, dataDirFrom, onnxModelPath } from '../files';
import { Layer3, loadSources, sourceStatus } from '../pipeline';
import type { CategorizeDeps } from './categorize-files';

export const OLLAMA_NOT_CONFIGURED = 'Ollama not configured (OLLAMA_URL, OLLAMA_MODEL): ONNX only.';

// What /upload and the categorize command run with: config/ and history.json read for each
// upload, each bank's ONNX model from models/, and Ollama for a second opinion when OLLAMA_URL
// and OLLAMA_MODEL are set (one per upload, shared by its banks).
export function defaultDeps(env: NodeJS.ProcessEnv): CategorizeDeps & { status: () => string[] } {
  const configDir = configDirFrom(env.CONFIG_DIR);
  const dataDir = dataDirFrom(env.DATA_DIR);
  const ollama = ollamaConfig(env);
  return {
    loadSources: () => loadSources(configDir, dataDir),
    classifiersForUpload: () => {
      const secondOpinion = ollama && ollamaClassifier(ollama);
      return {
        layer3For: (bank: Bank): Layer3 => ({
          classifier: onnxClassifier(onnxModelPath(bank)),
          ...(secondOpinion && { secondOpinion }),
        }),
        warnings: secondOpinion ? [] : [OLLAMA_NOT_CONFIGURED],
      };
    },
    // For the startup log: counts and the model name only.
    status: () => [
      ...sourceStatus(loadSources(configDir, dataDir)),
      ollama ? `Ollama: ${ollama.model}, second opinion` : 'Ollama: not configured, ONNX only',
    ],
  };
}
