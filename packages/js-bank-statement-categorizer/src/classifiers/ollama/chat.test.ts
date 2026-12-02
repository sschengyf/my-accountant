import { chat } from './chat';

const config = { url: 'http://ollama.test', model: 'mock-model' };
const messages = [{ role: 'user' as const, content: 'hello' }];

// A fetch that answers after `delay` ms unless the request's signal aborts first.
const slowFetch =
  (delay: number): typeof fetch =>
  (_input, init) =>
    new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(Response.json({ message: { content: 'x' } })), delay);
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(init.signal!.reason);
      });
    });

describe('chat', () => {
  it('posts a non-streaming request without thinking and returns the content', async () => {
    const requests: { url: string; body: unknown }[] = [];
    const fetchFn: typeof fetch = async (input, init) => {
      requests.push({ url: String(input), body: JSON.parse(String(init?.body)) });
      return Response.json({ message: { role: 'assistant', content: '{"a":1}' } });
    };
    expect(await chat(config, messages, 1000, fetchFn)).toEqual({ ok: true, content: '{"a":1}' });
    expect(requests).toEqual([
      {
        url: 'http://ollama.test/api/chat',
        body: {
          model: 'mock-model',
          messages,
          stream: false,
          think: false,
          options: { temperature: 0 },
        },
      },
    ]);
  });

  it('treats HTTP errors and connection failures as unavailable', async () => {
    const httpError: typeof fetch = async () => new Response('model not found', { status: 404 });
    const refused: typeof fetch = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await chat(config, messages, 1000, httpError)).toEqual({
      ok: false,
      failure: 'unavailable',
    });
    expect(await chat(config, messages, 1000, refused)).toEqual({
      ok: false,
      failure: 'unavailable',
    });
  });

  it('times out', async () => {
    expect(await chat(config, messages, 10, slowFetch(1000))).toEqual({
      ok: false,
      failure: 'timeout',
    });
  });

  it('treats a body that is not JSON or has no content as unreadable', async () => {
    const notJson: typeof fetch = async () => new Response('<html>');
    const noContent: typeof fetch = async () => Response.json({ done: true });
    expect(await chat(config, messages, 1000, notJson)).toEqual({
      ok: false,
      failure: 'unreadable',
    });
    expect(await chat(config, messages, 1000, noContent)).toEqual({
      ok: false,
      failure: 'unreadable',
    });
  });
});
