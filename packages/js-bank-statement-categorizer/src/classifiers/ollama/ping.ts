import type { OllamaConfig } from './config';

export const PING_TIMEOUT_MS = 2_000;

// Whether Ollama answers at all (GET /api/tags, the cheapest call), for the status shown to the
// user. Never throws.
export async function pingOllama(
  config: Pick<OllamaConfig, 'url'>,
  fetchFn: typeof fetch = fetch,
  timeoutMs = PING_TIMEOUT_MS,
): Promise<boolean> {
  try {
    const response = await fetchFn(`${config.url}/api/tags`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
}
