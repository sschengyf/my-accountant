import { configDirFrom, dataDirFrom, reportPath } from './paths';
import { formatReport } from './report';
import { readCategories, writeSplits } from './split';
import { dockerRunning, imageExists, MODELLER_IMAGE, trainAll } from './train';
import { writeFileAtomic } from './write-file-atomic';

const USAGE = 'Usage: eval <split|train|evaluate|all>';

const dataDir = dataDirFrom(process.env.DATA_DIR);
const configDir = configDirFrom(process.env.CONFIG_DIR);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function split() {
  const result = writeSplits(dataDir, configDir);
  if (!result.ok) fail(result.error);
  result.lines.forEach((line) => console.log(line));
}

function train() {
  if (!dockerRunning()) fail('Docker is not running. Start Docker and try again.');
  if (!imageExists()) {
    fail(
      `Docker image ${MODELLER_IMAGE} not found. Build it: (cd packages/transaction-modeller && docker build -t ${MODELLER_IMAGE} .)`,
    );
  }
  const failed = trainAll(dataDir).filter((result) => !result.ok);
  failed.forEach(({ split, bank }) => console.error(`Training failed: ${split}/${bank}`));
  return failed.length;
}

async function evaluate() {
  const config = readCategories(configDir);
  if (!config.ok) fail(config.error);
  // Imported here: loading it starts the sentence embedder, which split and train do not need.
  const { evaluateAll } = await import('./evaluate');
  const report = await evaluateAll(dataDir, config.config);
  if ('error' in report) fail(report.error);
  writeFileAtomic(reportPath(dataDir), JSON.stringify(report, null, 2) + '\n');
  console.log(formatReport(report));
  const failed = [...Object.values(report.time), ...Object.values(report.merchant)];
  return failed.filter((result) => !result.ok).length;
}

async function main(command: string | undefined) {
  switch (command) {
    case 'split':
      return split();
    case 'train':
      return process.exit(train() > 0 ? 1 : 0);
    case 'evaluate':
      return process.exit((await evaluate()) > 0 ? 1 : 0);
    case 'all': {
      split();
      const trainFailures = train();
      const evalFailures = await evaluate();
      return process.exit(trainFailures + evalFailures > 0 ? 1 : 0);
    }
    default:
      fail(USAGE);
  }
}

main(process.argv[2]);
