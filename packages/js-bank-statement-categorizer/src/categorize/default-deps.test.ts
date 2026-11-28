import { defaultDeps, OLLAMA_NOT_CONFIGURED } from './default-deps';

// The real ONNX module starts loading the sentence embedder on import.
jest.mock('../classifiers/onnx', () => ({
  classifyWithOnnx: jest.fn(),
  onnxClassifier: (modelPath: string) => ({ name: 'onnx', modelPath, classify: jest.fn() }),
}));

const env = { CONFIG_DIR: '/mock/config', DATA_DIR: '/mock/data' };

describe('defaultDeps', () => {
  it("gives one upload's banks the same Ollama classifier, and a new one per upload", () => {
    const deps = defaultDeps({
      ...env,
      OLLAMA_URL: 'http://ollama.test',
      OLLAMA_MODEL: 'mock-model',
    });
    const upload = deps.classifiersForUpload();
    const asb = upload.layer3For('asb');
    const anz = upload.layer3For('anz');
    expect(asb.secondOpinion).toBeDefined();
    expect(anz.secondOpinion).toBe(asb.secondOpinion);
    expect(asb.classifier).not.toBe(anz.classifier);
    expect(upload.warnings).toEqual([]);
    expect(deps.ollamaModel).toBe('mock-model');
    expect(deps.classifiersForUpload().layer3For('asb').secondOpinion).not.toBe(asb.secondOpinion);
  });

  it('uses ONNX only and says so without OLLAMA_URL and OLLAMA_MODEL', () => {
    const deps = defaultDeps(env);
    const upload = deps.classifiersForUpload();
    expect(deps.ollamaModel).toBeUndefined();
    expect(upload.layer3For('asb').secondOpinion).toBeUndefined();
    expect(upload.warnings).toEqual([OLLAMA_NOT_CONFIGURED]);
  });
});
