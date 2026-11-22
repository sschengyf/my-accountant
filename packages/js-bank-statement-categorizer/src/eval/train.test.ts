import { dockerTrainArgs, productionRun, splitRun } from './train';

describe('dockerTrainArgs', () => {
  it('mounts the eval dir and passes container paths to train.py', () => {
    const args = dockerTrainArgs('/data/eval', splitRun('time', 'asb'));
    expect(args).toContain('/data/eval:/eval');
    expect(args).toContain('transaction-modeller-cache:/home/jovyan/.cache');
    expect(args.some((arg) => arg.endsWith(':/models'))).toBe(false);
    expect(args.slice(-7)).toEqual([
      '--entrypoint',
      'python',
      'transaction-modeller',
      '/app/train.py',
      'asb',
      '/eval/time/asb/train.csv',
      '/eval/time/asb/model',
    ]);
  });

  it('writes production models straight into the mounted models directory', () => {
    const args = dockerTrainArgs('/data/eval', productionRun('anz', '/repo/models'));
    expect(args).toContain('/repo/models:/models');
    expect(args.slice(-3)).toEqual(['anz', '/eval/production/anz/train.csv', '/models']);
  });
});
