import { Transaction } from 'js-bank-statement-core';

export type TransactionCategorized = Transaction & {
  'Predicted Category': string;
  Probability: number;
};
