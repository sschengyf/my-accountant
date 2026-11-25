import { parseReply } from './parse-reply';

describe('parseReply', () => {
  it('reads the category and confidence', () => {
    expect(parseReply('{"category": "Groceries", "confident": true}')).toEqual({
      ok: true,
      category: 'Groceries',
      confident: true,
    });
  });

  it('tolerates whitespace, line breaks and a code fence', () => {
    expect(parseReply('\n{\n"category": " Groceries ",\n"confident": false\n}\n')).toEqual({
      ok: true,
      category: 'Groceries',
      confident: false,
    });
    expect(parseReply('```json\n{"category": "Groceries", "confident": true}\n```')).toMatchObject({
      ok: true,
      category: 'Groceries',
    });
  });

  it.each([
    'Groceries',
    'The category is {"category": "Groceries", "confident": true}',
    '["Groceries"]',
    'null',
    '{"category": "", "confident": true}',
    '{"category": "Groceries"}',
    '{"category": "Groceries", "confident": "true"}',
    '{"category": 3, "confident": true}',
  ])('rejects %s', (text) => {
    expect(parseReply(text)).toEqual({ ok: false });
  });
});
