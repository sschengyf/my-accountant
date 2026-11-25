export type OllamaConfig = {
  url: string; // e.g. http://localhost:11434
  model: string;
  timeoutMs: number; // one request
  deadlineMs: number; // all requests of one upload
};

export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_DEADLINE_MS = 180_000;

const milliseconds = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value !== undefined && Number.isInteger(n) && n > 0 ? n : fallback;
};

// From OLLAMA_URL, OLLAMA_MODEL, OLLAMA_TIMEOUT_MS and OLLAMA_DEADLINE_MS. Without both URL and
// model there is no Ollama classifier, only ONNX.
export function ollamaConfig(env: NodeJS.ProcessEnv): OllamaConfig | undefined {
  const url = env.OLLAMA_URL?.trim().replace(/\/+$/, '');
  const model = env.OLLAMA_MODEL?.trim();
  if (!url || !model) return undefined;
  return {
    url,
    model,
    timeoutMs: milliseconds(env.OLLAMA_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    deadlineMs: milliseconds(env.OLLAMA_DEADLINE_MS, DEFAULT_DEADLINE_MS),
  };
}
