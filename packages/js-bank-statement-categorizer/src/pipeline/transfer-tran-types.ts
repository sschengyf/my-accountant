import { Bank } from 'js-bank-statement-core';

// Tran Types that only transfers use. Counted in the labelled data of all 11 accounts on 2026-11-23,
// labelled rows only (transfer / spending): ANZ Transfer 303 / 0, ASB TFR OUT 221 / 1 (one GST
// payment, kept: the list only sends rows to review), Kiwibank CREDIT TRANSFER 63 / 0. Types used
// by both (such as ASB TFR IN, 214 / 35) are left out.
export const TRANSFER_ONLY_TRAN_TYPES: Record<Bank, string[]> = {
  anz: ['Transfer'],
  asb: ['TFR OUT'],
  kiwibank: ['CREDIT TRANSFER'],
};
