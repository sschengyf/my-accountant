// The server's responses, as documented in docs/server-api.md. The client depends on that
// contract only, not on the server's code.

export type FileState = { name: string; state: 'loaded' | 'missing' | 'invalid' };

export type Status = {
  status: string[];
  files: FileState[];
  ollama: { model: string; reachable: boolean } | null;
};

export type FileOutcome = { account: string; rows: number } | { error: string };

export type Summary = {
  files: FileOutcome[];
  sources: Partial<Record<Source, number>>;
  transfers: { outgoing: number; paired: number; incomingReview: number };
  leftOut: Record<string, number>;
  warnings: string[];
  hints: string[];
  saved: number;
};

export type Source = 'bank-rule' | 'account-rule' | 'history' | 'llm' | 'onnx' | 'review';

export type LabelSummary = {
  statementFiles: number;
  statementRows: number;
  exact: number;
  near: number;
  ambiguous: number;
  unmatched: number;
  unmatchedInterest: number;
  transfers: number;
  ledgerRows: number;
  unusedLedgerRows: number;
  unlabelledLedgerRows: number;
};

export type AccountOutcome =
  | { accountDir: string; summary: LabelSummary }
  | { accountDir: string; error: string }
  | { accountDir: string; skipped: string };

export type HistoryStats = { accounts: number; merchants: number; rows: number };

export type HistoryRefreshed = {
  accounts: AccountOutcome[];
  history: { before: HistoryStats | null; after: HistoryStats };
};
