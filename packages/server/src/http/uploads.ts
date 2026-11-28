import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';

export const MAX_STATEMENT_BYTES = 5 * 1024 * 1024;
export const MAX_STATEMENTS = 20;
export const MAX_LEDGER_BYTES = 20 * 1024 * 1024;

// Files stay in memory; the use cases decide what is written.
const statements = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_STATEMENT_BYTES, files: MAX_STATEMENTS },
}).fields([
  { name: 'files', maxCount: MAX_STATEMENTS },
  { name: 'file', maxCount: 1 }, // the single-file field older clients of /upload send
]);

const ledger = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_LEDGER_BYTES, files: 1 },
}).single('ledger');

// Limits and malformed multipart bodies are the client's: a JSON 400, never the default HTML
// error page. Only the error code is logged.
const rejecting =
  (parse: RequestHandler, log: (line: string) => void): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) =>
    parse(req, res, (error: unknown) => {
      if (!error) return next();
      const code = (error as { code?: string }).code ?? 'malformed';
      log(`upload rejected: ${code}`);
      res.status(400).json({
        error:
          error instanceof multer.MulterError
            ? `Upload rejected: ${error.message}.`
            : 'Upload rejected: the multipart body could not be read.',
      });
    });

export const statementUpload = (log: (line: string) => void) => rejecting(statements, log);
export const ledgerUpload = (log: (line: string) => void) => rejecting(ledger, log);

export type UploadedText = { name: string; text: string };

export const uploadedStatements = (req: Request): UploadedText[] => {
  const fields = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
  return [...(fields.files ?? []), ...(fields.file ?? [])].map((file) => ({
    name: file.originalname,
    text: file.buffer.toString('utf-8'),
  }));
};

export const uploadedLedger = (req: Request): string | undefined =>
  req.file?.buffer.toString('utf-8');
