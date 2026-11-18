import { dockerTrainArgs } from './train';

describe('dockerTrainArgs', () => {
  it('mounts the eval dir and passes container paths to train.py', () => {
    const args = dockerTrainArgs('/data/eval', 'time', 'asb');
    expect(args).toContain('/data/eval:/eval');
    expect(args).toContain('transaction-modeller-cache:/home/jovyan/.cache');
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
});
