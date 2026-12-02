import fs from 'fs';
import os from 'os';
import path from 'path';
import { writeFileAtomic } from './write-file-atomic';

describe('writeFileAtomic', () => {
  it('creates the directory, writes the content and leaves no temp file behind', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'labeller-'));
    const filePath = path.join(dir, 'labelled', 'out.csv');
    writeFileAtomic(filePath, 'a,b\n');
    expect(fs.readFileSync(filePath, 'utf-8')).toBe('a,b\n');
    expect(fs.readdirSync(path.dirname(filePath))).toEqual(['out.csv']);
    fs.rmSync(dir, { recursive: true });
  });
});
