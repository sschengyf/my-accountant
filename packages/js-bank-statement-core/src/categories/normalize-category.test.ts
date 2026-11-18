import { formatCategory, normalizeCategory } from './normalize-category';

describe('formatCategory', () => {
  it.each([
    ['Food & Dining ► Groceries', 'Food & Dining > Groceries'],
    ['Refund ►  Groceries', 'Refund > Groceries'],
    ['Food & Dining>Groceries', 'Food & Dining > Groceries'],
    ['  Bills  >  Gas ', 'Bills > Gas'],
    ['Company cost', 'Company cost'],
    ['', ''],
    ['Refund ►', 'Refund'],
    ['A >> B', 'A > B'],
    ['>', ''],
  ])('formats %j as %j', (input, expected) => {
    expect(formatCategory(input)).toBe(expected);
  });

  it('keeps commas that list several categories', () => {
    expect(formatCategory('Bills ► Gas, Bills ► Electricity')).toBe(
      'Bills > Gas, Bills > Electricity',
    );
  });
});

describe('normalizeCategory', () => {
  const aliases = {
    Donation: 'Social/Gift/Donation',
    'Refund ► Other': 'Refund',
  };

  it('applies an alias after formatting', () => {
    expect(normalizeCategory('Donation', aliases)).toBe('Social/Gift/Donation');
    expect(normalizeCategory('Refund > Other', aliases)).toBe('Refund');
    expect(normalizeCategory('Refund ►  Other', aliases)).toBe('Refund');
  });

  it('only formats a category without an alias', () => {
    expect(normalizeCategory('Food & Dining ► Groceries', aliases)).toBe(
      'Food & Dining > Groceries',
    );
  });

  it('does not follow alias chains', () => {
    expect(normalizeCategory('A', { A: 'B', B: 'C' })).toBe('B');
  });
});
