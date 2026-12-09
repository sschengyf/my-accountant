import { existsSync, readdirSync, readFileSync } from 'fs';
import path from 'path';

// Every version in the repository is exact (PLAN.md stage 8), so an upgrade is always a deliberate
// change: npm dependencies, the package manager, Node, and the Docker base images.
const REPO_ROOT = path.resolve(__dirname, '..');
const EXACT = /^\d+\.\d+\.\d+$/;
const FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
  'resolutions',
  'overrides',
];

const read = (file: string) => readFileSync(path.join(REPO_ROOT, file), 'utf-8');
const packageDirs = readdirSync(path.join(REPO_ROOT, 'packages'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => path.join('packages', entry.name));
const packageFiles = [
  'package.json',
  ...packageDirs
    .map((dir) => path.join(dir, 'package.json'))
    .filter((file) => existsSync(path.join(REPO_ROOT, file))),
];
const dockerfiles = packageDirs
  .map((dir) => path.join(dir, 'Dockerfile'))
  .filter((file) => existsSync(path.join(REPO_ROOT, file)));
const root = JSON.parse(read('package.json'));

const notExact = (file: string): string[] => {
  const manifest = JSON.parse(read(file));
  return FIELDS.flatMap((field) =>
    Object.entries<string>(manifest[field] ?? {})
      .filter(([, version]) => !EXACT.test(version))
      .map(([name, version]) => `${file}: ${name}@${version}`),
  );
};

// External base images (`FROM image:tag`, not `FROM <stage>`), each with its file.
const baseImages = (file: string) =>
  [...read(file).matchAll(/^FROM\s+(\S+)/gm)]
    .map((match) => match[1])
    .filter((image) => image.includes(':') || image.includes('/'))
    .map((image) => ({ file, image }));

describe('versions', () => {
  it('finds the root, the workspace packages and their Dockerfiles', () => {
    expect(packageFiles.length).toBeGreaterThanOrEqual(6);
    expect(dockerfiles.length).toBeGreaterThanOrEqual(3);
  });

  it.each(packageFiles)('%s pins every dependency to an exact version', (file) => {
    expect(notExact(file)).toEqual([]);
  });

  it('pins the package manager', () => {
    expect(root.packageManager).toMatch(/^yarn@\d+\.\d+\.\d+$/);
  });

  it('pins Node to one exact version in engines, .nvmrc and every node image', () => {
    const node = root.engines?.node;
    expect(node).toMatch(EXACT);
    expect(read('.nvmrc').trim()).toBe(node);
    const nodeImages = dockerfiles
      .flatMap(baseImages)
      .filter(({ image }) => image.startsWith('node:'));
    expect(nodeImages.length).toBeGreaterThan(0);
    expect(nodeImages.filter(({ image }) => image !== `node:${node}-slim`)).toEqual([]);
  });

  it('tags every base image with a patch version or a date, never latest', () => {
    const exactTag = /:(\d+\.\d+\.\d+(-[a-z]+)?|\d{4}-\d{2}-\d{2})$/;
    expect(dockerfiles.flatMap(baseImages).filter(({ image }) => !exactTag.test(image))).toEqual(
      [],
    );
  });
});
