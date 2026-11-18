import { payeeKey } from './payee-key';

describe('payeeKey', () => {
  it.each([
    ['Mock Store 1234', 'mock store'],
    ['MOCK*STORE #12', 'mockstore'],
    ['SQ *MOCK STORE', 'sq mock store'],
    ['Mock  Store   Branch', 'mock store branch'],
    ['  mock store  ', 'mock store'],
    ['Mock Store A123B', 'mock store ab'],
    ['1234', ''],
    ['', ''],
  ])('turns %j into %j', (payee, key) => {
    expect(payeeKey(payee)).toBe(key);
  });
});
