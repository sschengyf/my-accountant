import fs from 'fs';
import path from 'path';
import { Bank, isBank, LabelledRow, parseLabelled } from 'js-bank-statement-core';
import { labelledDir } from '../files';

// Labelled files from before a format change (e.g. the Counterparty Account column) fail to parse.
const RERUN_LABELLER = 'Run the labeller again (yarn refresh-history).';

export type BankFile = { bank: Bank; rows: LabelledRow[] };

export type LabelledFilesResult = { ok: true; files: BankFile[] } | { ok: false; error: string };

// Reads data/labelled/<bank>-<account>.csv. Labelled file names are account slugs, which
// hold no account numbers, so they may appear in messages.
export function readLabelledFiles(dataDir: string): LabelledFilesResult {
  const dir = labelledDir(dataDir);
  if (!fs.existsSync(dir))
    return { ok: false, error: 'data/labelled not found. Run the labeller first.' };
  const names = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.csv'))
    .sort();
  const files: BankFile[] = [];
  for (const name of names) {
    const bank = name.split('-')[0];
    if (!isBank(bank)) continue;
    const parsed = parseLabelled(fs.readFileSync(path.join(dir, name), 'utf-8'));
    if (!parsed.ok)
      return { ok: false, error: `labelled/${name}: ${parsed.error} ${RERUN_LABELLER}` };
    files.push({ bank, rows: parsed.rows });
  }
  if (files.length === 0) return { ok: false, error: 'No labelled files found.' };
  return { ok: true, files };
}
