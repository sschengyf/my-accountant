import fs from 'fs';
import path from 'path';
import { parseCategoriesConfig } from './categories-config';

describe('parseCategoriesConfig', () => {
  it('accepts a valid config and formats names and aliases', () => {
    expect(
      parseCategoriesConfig({
        categories: [
          { name: 'Food & Dining ► Groceries', description: 'Supermarkets' },
          { name: 'Social/Gift/Donation' },
        ],
        aliases: {
          Donation: 'Social/Gift/Donation',
          'Groceries ►  Old': 'Food & Dining>Groceries',
        },
      }),
    ).toEqual({
      ok: true,
      config: {
        categories: [
          { name: 'Food & Dining > Groceries', description: 'Supermarkets' },
          { name: 'Social/Gift/Donation' },
        ],
        aliases: {
          Donation: 'Social/Gift/Donation',
          'Groceries > Old': 'Food & Dining > Groceries',
        },
      },
    });
  });

  it('treats missing aliases as none', () => {
    const result = parseCategoriesConfig({ categories: [{ name: 'Interest' }] });
    expect(result).toEqual({
      ok: true,
      config: { categories: [{ name: 'Interest' }], aliases: {} },
    });
  });

  it.each([
    [null, 'Expected an object with a "categories" array.'],
    [{ categories: {} }, 'Expected an object with a "categories" array.'],
    [{ categories: [] }, '"categories" is empty.'],
    [{ categories: [{ name: ' ' }] }, 'categories[0] needs a non-empty "name".'],
    [{ categories: [{ name: ' > ' }] }, 'categories[0] needs a non-empty "name".'],
    [
      { categories: [{ name: 'A', description: 1 }] },
      'categories[0].description must be a string.',
    ],
    [{ categories: [{ name: 'A' }], aliases: [] }, '"aliases" must be an object.'],
    [{ categories: [{ name: 'A ► B' }, { name: 'A > B' }] }, 'Duplicate categories: A > B.'],
    [{ categories: [{ name: 'A' }], aliases: { B: 1 } }, 'Alias "B" must map to a string.'],
    [
      { categories: [{ name: 'A' }], aliases: { 'B>C': 'A', 'B ► C': 'A' } },
      'Duplicate aliases: B > C.',
    ],
    [
      { categories: [{ name: 'A' }, { name: 'B' }], aliases: { A: 'B' } },
      'Aliases that are also categories: A.',
    ],
    [
      { categories: [{ name: 'A' }], aliases: { B: 'C' } },
      'Aliases point to unknown categories: C.',
    ],
  ])('rejects %j', (json, error) => {
    expect(parseCategoriesConfig(json)).toEqual({ ok: false, error });
  });
});

describe('config/categories.example.json', () => {
  it('is a valid categories config', () => {
    const file = path.resolve(
      __dirname,
      '..',
      '..',
      '..',
      '..',
      'config',
      'categories.example.json',
    );
    expect(parseCategoriesConfig(JSON.parse(fs.readFileSync(file, 'utf-8'))).ok).toBe(true);
  });
});
