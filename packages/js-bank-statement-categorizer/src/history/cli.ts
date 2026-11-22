import { loadCategories, requireLoaded } from '../config';
import { configDirFrom, dataDirFrom } from '../files';
import { readLabelledFiles } from '../samples';
import { writeHistory } from './write-history';

// build-history: data/labelled/*.csv → data/history.json.
function main(): number {
  const dataDir = dataDirFrom(process.env.DATA_DIR);
  const configDir = configDirFrom(process.env.CONFIG_DIR);
  const categories = requireLoaded(
    loadCategories(configDir),
    'config/categories.json',
    'Create it with the labeller: suggest-categories.',
  );
  if (!categories.ok) return fail(categories.error);
  const labelled = readLabelledFiles(dataDir);
  if (!labelled.ok) return fail(labelled.error);
  const result = writeHistory(dataDir, labelled.files, categories.value);
  if (!result.ok) return fail(`${result.error} history.json was not changed.`);
  console.log(result.line);
  return 0;
}

function fail(message: string): number {
  console.error(message);
  return 1;
}

process.exit(main());
