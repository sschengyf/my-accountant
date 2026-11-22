import fs from 'fs';
import os from 'os';
import path from 'path';
import { installModel } from './production';

describe('installModel', () => {
  let root: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'install-model-'));
    fs.mkdirSync(path.join(root, 'trained'));
    fs.mkdirSync(path.join(root, 'models'));
    fs.writeFileSync(path.join(root, 'models', 'anz_transaction_classifier.onnx'), 'old model');
    fs.writeFileSync(path.join(root, 'models', 'anz_transaction_categories.json'), 'old list');
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const read = (name: string) => fs.readFileSync(path.join(root, 'models', name), 'utf-8');

  it('copies both files when training wrote both', () => {
    fs.writeFileSync(path.join(root, 'trained', 'anz_transaction_classifier.onnx'), 'new model');
    fs.writeFileSync(path.join(root, 'trained', 'anz_transaction_categories.json'), 'new list');
    expect(installModel(path.join(root, 'trained'), path.join(root, 'models'), 'anz')).toBe(true);
    expect(read('anz_transaction_classifier.onnx')).toBe('new model');
    expect(read('anz_transaction_categories.json')).toBe('new list');
  });

  it('keeps the old pair when training wrote only one file', () => {
    fs.writeFileSync(path.join(root, 'trained', 'anz_transaction_classifier.onnx'), 'new model');
    expect(installModel(path.join(root, 'trained'), path.join(root, 'models'), 'anz')).toBe(false);
    expect(read('anz_transaction_classifier.onnx')).toBe('old model');
    expect(read('anz_transaction_categories.json')).toBe('old list');
  });
});
