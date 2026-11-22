import { Bank } from 'js-bank-statement-core';

// Tran Types that only transfers use. Counted in the labelled data on 2026-11-19, labelled rows
// only (transfer / spending): ANZ Transfer 44 / 0, ASB TFR OUT 55 / 0, Kiwibank CREDIT TRANSFER
// 23 / 0. Types used by both (such as ASB TFR IN, 139 / 35) are left out. Recheck in stage 2b.
export const TRANSFER_ONLY_TRAN_TYPES: Record<Bank, string[]> = {
  anz: ['Transfer'],
  asb: ['TFR OUT'],
  kiwibank: ['CREDIT TRANSFER'],
};
