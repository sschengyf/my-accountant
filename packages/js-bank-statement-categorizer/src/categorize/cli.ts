import fs from 'fs';
import path from 'path';
import { agentContextDir, fromRepoRoot, writeFileAtomic } from '../files';
import { sourceStatus } from '../pipeline';
import { categorizeFiles, UploadedFile } from './categorize-files';
import { defaultDeps } from './default-deps';

type Input = { ok: true; files: UploadedFile[] } | { ok: false; error: string };

const isCsv = (name: string) => name.toLowerCase().endsWith('.csv');

// A file, or the .csv files directly in a folder, in name order. Statement file names can hold
// account numbers, so errors give the argument's position and the error code, never the path.
function readInput(arg: string, position: number): Input {
  try {
    const target = fromRepoRoot(arg);
    const paths = fs.statSync(target).isDirectory()
      ? fs
          .readdirSync(target)
          .filter(isCsv)
          .sort()
          .map((name) => path.join(target, name))
          .filter((file) => fs.statSync(file).isFile())
      : [target];
    return {
      ok: true,
      files: paths.map((file) => ({
        name: path.basename(file),
        text: fs.readFileSync(file, 'utf-8'),
      })),
    };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? 'unreadable';
    return { ok: false, error: `Argument ${position}: cannot read (${code}).` };
  }
}

// A name that sorts by time and never overwrites an earlier run (UTC, to the second).
const outputName = (now: Date) =>
  `money-wiz-${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}Z.csv`;

// categorize <file or folder...>: the same steps as POST /upload, without the server. Relative
// paths are from the repo root (yarn workspace runs scripts in the package folder). Writes the
// CSV to agent-context/ and prints the summary. An unreadable argument is reported and skipped.
async function main(args: string[]) {
  if (args.length === 0) {
    console.error('Usage: categorize <statement.csv or folder...>');
    return 1;
  }
  const inputs = args.map((arg, i) => readInput(arg, i + 1));
  inputs.forEach((input) => !input.ok && console.error(input.error));
  const files = inputs.flatMap((input) => (input.ok ? input.files : []));
  if (files.length === 0) {
    console.error('No statement to process.');
    return 1;
  }
  const deps = defaultDeps(process.env);
  sourceStatus(deps.sources).forEach((line) => console.log(line));
  const result = await categorizeFiles(files, deps);
  console.log(JSON.stringify(result.summary, null, 2));
  if (!result.ok) {
    console.error('No statement could be processed.');
    return 1;
  }
  const out = path.join(agentContextDir, outputName(new Date()));
  writeFileAtomic(out, result.csv);
  console.log(`Wrote agent-context/${path.basename(out)}`);
  return inputs.every((input) => input.ok) ? 0 : 1;
}

main(process.argv.slice(2)).then((code) => process.exit(code));
