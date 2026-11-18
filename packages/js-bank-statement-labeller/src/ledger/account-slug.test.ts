import { accountSlug } from './account-slug';

describe('accountSlug', () => {
  it.each([
    ['ASB Functor Limited', 'asb-functor-limited'],
    ['Kiwibank free-up', 'kiwibank-free-up'],
    ['ANZ go', 'anz-go'],
    ['Investnow - Functor', 'investnow-functor'],
    [' Mock  Account! ', 'mock-account'],
  ])('turns %j into %j', (name, slug) => {
    expect(accountSlug(name)).toBe(slug);
  });
});
