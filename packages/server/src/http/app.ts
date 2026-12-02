import express, { Request, RequestHandler, Response } from 'express';
import type { CategorizeResult, Summary, UploadedFile } from 'js-bank-statement-categorizer';
import type { CategorizeStatementsResult, RefreshHistoryResult } from '../use-cases';
import { localHost, localOnly } from './local-only';
import { ledgerUpload, statementUpload, uploadedLedger, uploadedStatements } from './uploads';

export const SUMMARY_HEADER = 'X-Categorize-Summary';

// `reachable`: whether Ollama answered just now; configured but down means ONNX only.
export type Status = { status: string[]; ollama: { model: string; reachable: boolean } | null };

export type AppDeps = {
  categorize: (files: UploadedFile[]) => Promise<CategorizeResult>; // /upload: nothing is saved
  categorizeStatements: (files: UploadedFile[]) => Promise<CategorizeStatementsResult>;
  refreshHistory: (ledger: string) => RefreshHistoryResult;
  status: () => Promise<Status>;
  encodeSummary: (summary: Summary) => string;
  log: (line: string) => void;
};

// Counts and account names only: no payees, amounts or file names.
const summaryLine = (summary: Summary) =>
  `${summary.files.length} file(s); sources ${JSON.stringify(summary.sources)}; ` +
  `left out ${Object.values(summary.leftOut).reduce((a, b) => a + b, 0)}` +
  summary.warnings.map((warning) => `; warning: ${warning}`).join('');

const REFRESH_STATUS = { invalid: 400, 'not-updated': 422 } as const;

// Unexpected errors can carry file paths or content: log the error's name and code only.
const failing = (
  handler: (req: Request, res: Response) => Promise<void> | void,
  log: AppDeps['log'],
) =>
  (async (req: Request, res: Response) => {
    try {
      await handler(req, res);
    } catch (error) {
      const { name, code } = error as NodeJS.ErrnoException;
      log(`${req.method} ${req.path} failed: ${name}${code ? ` (${code})` : ''}`);
      res.status(500).json({ error: 'Internal server error.' });
    }
  }) as RequestHandler;

export function createApp(deps: AppDeps) {
  const app = express();
  const { log } = deps;

  app.get('/health', (req, res) => {
    res.status(200).send('OK');
  });

  app.use('/api', localHost);

  app.get(
    '/api/status',
    failing(async (req, res) => {
      res.json(await deps.status());
    }, log),
  );

  // POST /upload: statements (multipart field `files`) → one MoneyWiz CSV with the summary in the
  // X-Categorize-Summary header. Kept for the Slack bot until it is retired; saves nothing.
  app.post(
    '/upload',
    statementUpload(log),
    failing(async (req, res) => {
      const files = uploadedStatements(req);
      if (files.length === 0) {
        res.status(400).json({ error: 'No file uploaded.' });
        return;
      }
      const result = await deps.categorize(files);
      log(`upload: ${summaryLine(result.summary)}`);
      res.setHeader(SUMMARY_HEADER, deps.encodeSummary(result.summary));
      if (!result.ok) {
        res
          .status(400)
          .json({ error: 'No statement could be processed.', summary: result.summary });
        return;
      }
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="money-wiz.csv"');
      res.send(result.csv);
    }, log),
  );

  // POST /api/categorize: statements → { summary, csv }; the statements are saved for the next
  // history refresh.
  app.post(
    '/api/categorize',
    localOnly,
    statementUpload(log),
    failing(async (req, res) => {
      const files = uploadedStatements(req);
      if (files.length === 0) {
        res.status(400).json({ error: 'No file uploaded.' });
        return;
      }
      const result = await deps.categorizeStatements(files);
      log(`categorize: ${summaryLine(result.summary)}; saved ${result.summary.saved}`);
      if (!result.ok) {
        res
          .status(400)
          .json({ error: 'No statement could be processed.', summary: result.summary });
        return;
      }
      res.json({ summary: result.summary, csv: result.csv });
    }, log),
  );

  // POST /api/history: a MoneyWiz export of all accounts (multipart field `ledger`) replaces the
  // ledger, then every account is labelled and history.json rebuilt.
  app.post(
    '/api/history',
    localOnly,
    ledgerUpload(log),
    failing((req, res) => {
      const ledger = uploadedLedger(req);
      if (ledger === undefined) {
        res.status(400).json({ error: 'No ledger uploaded.' });
        return;
      }
      const result = deps.refreshHistory(ledger);
      if (result.ok) {
        const { before, after } = result.history;
        log(
          `history: ${result.accounts.length} account(s) labelled; ` +
            `merchants ${before?.merchants ?? 0} → ${after.merchants}, rows ${before?.rows ?? 0} → ${after.rows}`,
        );
        res.json(result);
        return;
      }
      log(`history: ${result.reason}`);
      res.status(REFRESH_STATUS[result.reason]).json(result);
    }, log),
  );

  return app;
}
