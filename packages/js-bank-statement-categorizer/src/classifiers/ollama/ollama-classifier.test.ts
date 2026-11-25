import { Transaction } from 'js-bank-statement-core';
import { ollamaClassifier } from './ollama-classifier';

const config = {
  url: 'http://ollama.test',
  model: 'mock-model',
  timeoutMs: 1000,
  deadlineMs: 10_000,
};
const context = {
  account: 'Mock Company',
  categories: [{ name: 'Groceries' }, { name: 'Fuel' }],
  examples: {},
};

const tx = (Payee: string): Transaction => ({
  Date: '2026/11/20',
  Payee,
  Memo: '',
  'Tran Type': 'EFTPOS',
  Amount: '-10.00',
});

const payeeOf = (init?: RequestInit) =>
  JSON.parse(JSON.parse(String(init?.body)).messages[1].content).payee as string;

const reply = (content: string) => Response.json({ message: { role: 'assistant', content } });

// A fake Ollama: `answer` maps a payee to a reply or a failure; `clock` advances `step` ms a call.
function fakeOllama(
  answer: (payee: string) => string | 'refused' | 'http-error' | 'hang',
  step = 0,
) {
  const asked: string[] = [];
  let time = 0;
  const fetchFn: typeof fetch = (_input, init) => {
    const payee = payeeOf(init);
    asked.push(payee);
    time += step;
    const a = answer(payee);
    if (a === 'refused') return Promise.reject(new TypeError('fetch failed'));
    if (a === 'http-error') return Promise.resolve(new Response('', { status: 500 }));
    if (a === 'hang') {
      return new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)),
      );
    }
    return Promise.resolve(reply(a));
  };
  return { asked, deps: { fetch: fetchFn, now: () => time } };
}

const groceries = '{"category": "Groceries", "confident": true}';

describe('ollamaClassifier', () => {
  it('asks once per merchant key and applies the answer to every row of it', async () => {
    const ollama = fakeOllama((payee) =>
      payee.startsWith('Mock Fuel') ? '{"category": "Fuel", "confident": false}' : groceries,
    );
    const classifier = ollamaClassifier(config, ollama.deps);
    const result = await classifier.classify(
      [tx('Mock Store 1'), tx('Mock Fuel'), tx('Mock Store 2')],
      context,
    );
    expect(ollama.asked).toEqual(['Mock Store 1', 'Mock Fuel']);
    expect(result).toEqual({
      ok: true,
      predictions: [
        { source: 'llm', category: 'Groceries', confident: true },
        { source: 'llm', category: 'Fuel', confident: false },
        { source: 'llm', category: 'Groceries', confident: true },
      ],
      warnings: [],
    });
  });

  it('asks about rows without a merchant key by their own payee and memo', async () => {
    const ollama = fakeOllama(() => groceries);
    const classifier = ollamaClassifier(config, ollama.deps);
    const noKey = (Memo: string): Transaction => ({ ...tx('1234'), Memo });
    await classifier.classify([noKey('Mock rent'), noKey('Mock gym'), noKey('Mock rent')], context);
    expect(ollama.asked).toEqual(['', '']);
  });

  it('remembers answers within the upload, per account', async () => {
    const ollama = fakeOllama(() => groceries);
    const classifier = ollamaClassifier(config, ollama.deps);
    await classifier.classify([tx('Mock Store')], context);
    await classifier.classify([tx('Mock Store')], context);
    await classifier.classify([tx('Mock Store')], { ...context, account: 'Mock Everyday' });
    expect(ollama.asked).toEqual(['Mock Store', 'Mock Store']);
  });

  it('leaves unreadable replies and timeouts unanswered, and keeps asking', async () => {
    const ollama = fakeOllama((payee) =>
      payee === 'Mock A' ? 'Groceries!' : payee === 'Mock B' ? 'hang' : groceries,
    );
    const classifier = ollamaClassifier({ ...config, timeoutMs: 10 }, ollama.deps);
    const result = await classifier.classify([tx('Mock A'), tx('Mock B'), tx('Mock C')], context);
    expect(result).toEqual({
      ok: true,
      predictions: [
        undefined,
        undefined,
        { source: 'llm', category: 'Groceries', confident: true },
      ],
      warnings: [
        'Ollama gave 1 unreadable replies for Mock Company.',
        'Ollama timed out on 1 merchant(s) of Mock Company.',
      ],
    });
  });

  it.each(['refused', 'http-error'] as const)(
    'stops asking for the rest of the upload once Ollama is unavailable (%s)',
    async (failure) => {
      const ollama = fakeOllama(() => failure);
      const classifier = ollamaClassifier(config, ollama.deps);
      const first = await classifier.classify([tx('Mock A'), tx('Mock B')], context);
      const second = await classifier.classify([tx('Mock C')], {
        ...context,
        account: 'Mock Other',
      });
      expect(ollama.asked).toEqual(['Mock A']);
      expect(first).toEqual({
        ok: true,
        predictions: [undefined, undefined],
        warnings: ['Ollama unavailable: 2 merchant(s) of Mock Company not classified by Ollama.'],
      });
      expect(second).toMatchObject({
        warnings: ['Ollama unavailable: 1 merchant(s) of Mock Other not classified by Ollama.'],
      });
    },
  );

  it('stops at the deadline, counted from the first request', async () => {
    // Each request takes 4 s of the 10 s deadline: the third starts at 8 s, the fourth is not sent.
    const ollama = fakeOllama(() => groceries, 4000);
    const classifier = ollamaClassifier(config, ollama.deps);
    const result = await classifier.classify(
      [tx('Mock A'), tx('Mock B'), tx('Mock C'), tx('Mock D')],
      context,
    );
    expect(ollama.asked).toEqual(['Mock A', 'Mock B', 'Mock C']);
    expect(result).toMatchObject({
      predictions: [
        { category: 'Groceries' },
        { category: 'Groceries' },
        { category: 'Groceries' },
        undefined,
      ],
      warnings: [
        'Ollama deadline reached: 1 merchant(s) of Mock Company not classified by Ollama.',
      ],
    });
  });

  it('counts a request cut short by the deadline as the deadline, not a timeout', async () => {
    let time = 1000; // time before the first request does not count
    const ollama = fakeOllama((payee) => (payee === 'Mock A' ? groceries : 'hang'));
    const classifier = ollamaClassifier(config, { ...ollama.deps, now: () => time });
    await classifier.classify([tx('Mock A')], context);
    // 9,990 ms after the first request: this one gets the 10 ms left, not its own 1,000 ms.
    time = 10_990;
    const result = await classifier.classify([tx('Mock B')], context);
    expect(result).toMatchObject({
      predictions: [undefined],
      warnings: [
        'Ollama deadline reached: 1 merchant(s) of Mock Company not classified by Ollama.',
      ],
    });
  });
});
