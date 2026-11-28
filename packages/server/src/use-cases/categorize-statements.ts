import { accountSlug } from 'js-bank-statement-core';
import type {
  AcceptedFile,
  CategorizeResult,
  Summary,
  UploadedFile,
} from 'js-bank-statement-categorizer';
import type { StatementStore } from '../storage';
import { statementFileName } from './statement-file-name';

export type CategorizeStatementsDeps = {
  categorize: (files: UploadedFile[]) => Promise<CategorizeResult>;
  statements: StatementStore;
};

// The summary of /api/categorize: the categorizer's summary plus how many statements were saved.
export type SavedSummary = Summary & { saved: number };

export type CategorizeStatementsResult =
  | { ok: true; csv: string; summary: SavedSummary }
  | { ok: false; summary: SavedSummary };

type Saved = { saved: boolean } | { warning: string };

// The labeller finds an account's statements in raw/<slug>/ and picks the parser from the slug's
// bank prefix, so a statement is saved only where the labeller will read it.
// A statement that was not UTF-8 is not saved: what would be kept is the decoded text with
// replacement characters, and every later history would learn the damaged payees.
function save(file: UploadedFile, accepted: AcceptedFile, store: StatementStore): Saved {
  if (accepted.notUtf8) {
    return { warning: `${accepted.account}: statement not saved, it is not UTF-8.` };
  }
  const dir = accountSlug(accepted.account);
  if (!dir.startsWith(`${accepted.bank}-`)) {
    return {
      warning: `${accepted.account}: statement not saved, the account name must start with the bank name.`,
    };
  }
  try {
    return { saved: store.save(dir, statementFileName(file.text), file.text) === 'saved' };
  } catch (error) {
    // File system errors carry paths, which can contain account numbers: the code only.
    const code = (error as NodeJS.ErrnoException).code ?? 'unknown';
    return { warning: `${accepted.account}: statement not saved (${code}).` };
  }
}

// Statements → MoneyWiz CSV, and every statement that was identified and parsed is kept in the
// data directory for the next history refresh. Saving never fails the upload: a statement that
// cannot be saved is a warning.
export async function categorizeStatements(
  files: UploadedFile[],
  deps: CategorizeStatementsDeps,
): Promise<CategorizeStatementsResult> {
  const result = await deps.categorize(files);
  if (!result.ok) return { ok: false, summary: { ...result.summary, saved: 0 } };

  const outcomes = result.accepted.map((accepted) =>
    save(files[accepted.file], accepted, deps.statements),
  );
  const warnings = outcomes.flatMap((outcome) => ('warning' in outcome ? [outcome.warning] : []));
  const saved = outcomes.filter((outcome) => 'saved' in outcome && outcome.saved).length;
  return {
    ok: true,
    csv: result.csv,
    summary: {
      ...result.summary,
      warnings: [...result.summary.warnings, ...warnings],
      saved,
    },
  };
}
