import { createHash } from 'crypto';

// The name a saved statement gets: derived from its content, never from the uploaded name (ASB
// files are all called Export.csv; ANZ and Kiwibank names start with the account number). The
// same statement uploaded twice lands on the same name; different statements never collide.
export const statementFileName = (text: string) =>
  `upload-${createHash('sha256').update(text).digest('hex').slice(0, 16)}.csv`;
