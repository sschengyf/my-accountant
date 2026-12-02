import { DEFAULT_DEADLINE_MS, DEFAULT_TIMEOUT_MS, ollamaConfig } from './config';

describe('ollamaConfig', () => {
  it('needs both the URL and the model', () => {
    expect(ollamaConfig({})).toBeUndefined();
    expect(ollamaConfig({ OLLAMA_URL: 'http://localhost:11434' })).toBeUndefined();
    expect(ollamaConfig({ OLLAMA_MODEL: 'mock-model' })).toBeUndefined();
    expect(ollamaConfig({ OLLAMA_URL: ' ', OLLAMA_MODEL: 'mock-model' })).toBeUndefined();
  });

  it('trims the URL and uses default limits', () => {
    expect(
      ollamaConfig({ OLLAMA_URL: 'http://localhost:11434/ ', OLLAMA_MODEL: ' mock-model ' }),
    ).toEqual({
      url: 'http://localhost:11434',
      model: 'mock-model',
      timeoutMs: DEFAULT_TIMEOUT_MS,
      deadlineMs: DEFAULT_DEADLINE_MS,
    });
  });

  it('reads the limits, ignoring values that are not positive whole numbers', () => {
    const env = { OLLAMA_URL: 'http://ollama:11434', OLLAMA_MODEL: 'mock-model' };
    expect(
      ollamaConfig({ ...env, OLLAMA_TIMEOUT_MS: '5000', OLLAMA_DEADLINE_MS: '60000' }),
    ).toMatchObject({ timeoutMs: 5000, deadlineMs: 60000 });
    expect(
      ollamaConfig({ ...env, OLLAMA_TIMEOUT_MS: '0', OLLAMA_DEADLINE_MS: 'soon' }),
    ).toMatchObject({ timeoutMs: DEFAULT_TIMEOUT_MS, deadlineMs: DEFAULT_DEADLINE_MS });
  });
});
