import { statementFileName } from './statement-file-name';

describe('statementFileName', () => {
  it('derives the name from the content only', () => {
    expect(statementFileName('a statement')).toMatch(/^upload-[0-9a-f]{16}\.csv$/);
    expect(statementFileName('a statement')).toBe(statementFileName('a statement'));
    expect(statementFileName('another statement')).not.toBe(statementFileName('a statement'));
  });
});
