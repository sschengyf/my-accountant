export type CsvResult = { ok: true; rows: string[][] } | { ok: false; error: string };

// RFC 4180 CSV: quoted fields may contain commas, line breaks and "" escapes.
// A quote only opens a quoted field at the start of the field; elsewhere it is literal text.
// Every field is returned as text. Blank lines are dropped.
export function parseCsv(text: string): CsvResult {
  const input = text.startsWith('﻿') ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let fieldStarted = false;
  let inQuotes = false;
  let line = 1;
  let quoteLine = 0;

  const endField = () => {
    row.push(field);
    field = '';
    fieldStarted = false;
  };
  const endRow = () => {
    endField();
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '\n') line++;
    if (inQuotes) {
      if (ch === '"' && input[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      quoteLine = line;
    } else if (ch === ',') {
      endField();
    } else if (ch === '\n') {
      endRow();
    } else if (ch !== '\r') {
      field += ch;
      fieldStarted = true;
    }
  }

  if (inQuotes) {
    return { ok: false, error: `Unterminated quoted field starting at line ${quoteLine}.` };
  }
  if (field !== '' || row.length > 0) endRow();

  return { ok: true, rows };
}
