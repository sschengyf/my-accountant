import fs from 'fs';

// The state of a config or data file the service can run without.
export type FileState<T> =
  | { status: 'loaded'; value: T }
  | { status: 'missing' }
  | { status: 'invalid'; error: string };

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

// Reads and validates a JSON file. Errors never quote the file's content.
export function readJsonFile<T>(file: string, parse: (json: unknown) => Parsed<T>): FileState<T> {
  if (!fs.existsSync(file)) return { status: 'missing' };
  let json: unknown;
  try {
    json = JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return { status: 'invalid', error: 'not valid JSON' };
  }
  const parsed = parse(json);
  return parsed.ok
    ? { status: 'loaded', value: parsed.value }
    : { status: 'invalid', error: parsed.error };
}
