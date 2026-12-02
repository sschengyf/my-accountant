import type { OllamaConfig } from './config';
import type { ChatMessage } from './prompt';

// `unavailable`: Ollama could not be reached or answered with an HTTP error, which later
// requests would repeat; `timeout` and `unreadable` concern this request only.
export type ChatResult =
  | { ok: true; content: string }
  | { ok: false; failure: 'unavailable' | 'timeout' | 'unreadable' };

// By name: fetch's errors come from Node's own realm, where `instanceof` checks can fail.
const errorName = (error: unknown) =>
  typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined;

// One non-streaming /api/chat request without thinking, at temperature 0. Never throws.
export async function chat(
  config: Pick<OllamaConfig, 'url' | 'model'>,
  messages: ChatMessage[],
  timeoutMs: number,
  fetchFn: typeof fetch,
): Promise<ChatResult> {
  try {
    const response = await fetchFn(`${config.url}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        messages,
        stream: false,
        think: false,
        options: { temperature: 0 },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return { ok: false, failure: 'unavailable' };
    const body = (await response.json()) as { message?: { content?: unknown } };
    const content = body?.message?.content;
    return typeof content === 'string'
      ? { ok: true, content }
      : { ok: false, failure: 'unreadable' };
  } catch (error) {
    const name = errorName(error);
    if (name === 'TimeoutError' || name === 'AbortError') return { ok: false, failure: 'timeout' };
    // A body that is not JSON is the model server's reply, not a connection problem.
    if (name === 'SyntaxError') return { ok: false, failure: 'unreadable' };
    return { ok: false, failure: 'unavailable' };
  }
}
