import { maxProbabilityPerRow } from './probabilities';

describe('maxProbabilityPerRow', () => {
  it('includes the last category of each row', () => {
    const probabilities = new Float32Array([0.1, 0.2, 0.7, 0.6, 0.3, 0.1]);
    expect(maxProbabilityPerRow(probabilities, 3)).toEqual([Math.fround(0.7), Math.fround(0.6)]);
  });

  it('returns one value per row', () => {
    expect(maxProbabilityPerRow([0.5, 0.5, 0.9, 0.1, 0.2, 0.8], 2)).toEqual([0.5, 0.9, 0.8]);
  });
});
