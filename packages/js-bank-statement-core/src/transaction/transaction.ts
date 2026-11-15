// One bank statement row, normalised across banks.
export type Transaction = {
  Date: string; // YYYY/MM/DD
  'Tran Type': string;
  Payee: string;
  Memo: string;
  Amount: string; // as written by the bank
  // The other party's account number, when the bank provides it (Kiwibank).
  counterpartyAccount?: string;
};
