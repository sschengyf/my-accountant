import { pingOllama } from './ping';

describe('pingOllama', () => {
  const config = { url: 'http://ollama.test' };

  it('is true when /api/tags answers', async () => {
    const urls: string[] = [];
    const fetchFn = (async (url: string) => {
      urls.push(url);
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
    expect(await pingOllama(config, fetchFn)).toBe(true);
    expect(urls).toEqual(['http://ollama.test/api/tags']);
  });

  it('is false on an HTTP error or no answer', async () => {
    expect(
      await pingOllama(config, (async () => new Response('', { status: 500 })) as typeof fetch),
    ).toBe(false);
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    expect(await pingOllama(config, down)).toBe(false);
  });
});
