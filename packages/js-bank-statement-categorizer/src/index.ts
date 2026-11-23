import express, { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import cors from 'cors';
import { categorizeFiles, defaultDeps, encodeSummary, Summary, UploadedFile } from './categorize';
import { sourceStatus } from './pipeline';

const app = express();
const PORT = process.env.PORT || 8000;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 20;
const SUMMARY_HEADER = 'X-Categorize-Summary';

// Read once at startup; restart after changing config/ or history.json.
const deps = defaultDeps(process.env);

// Files stay in memory: nothing is written to disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES },
}).fields([
  { name: 'files', maxCount: MAX_FILES },
  { name: 'file', maxCount: 1 }, // the single-file field older clients send
]);

app.use(cors({ exposedHeaders: [SUMMARY_HEADER] }));

// Counts and account names only: no payees, amounts or file names.
const logSummary = (summary: Summary) =>
  console.log(
    `upload: ${summary.files.length} file(s); sources ${JSON.stringify(summary.sources)}; ` +
      `left out ${Object.values(summary.leftOut).reduce((a, b) => a + b, 0)}` +
      summary.warnings.map((warning) => `; warning: ${warning}`).join(''),
  );

const uploadedFiles = (req: Request): UploadedFile[] => {
  const fields = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
  return [...(fields.files ?? []), ...(fields.file ?? [])].map((file) => ({
    name: file.originalname,
    text: file.buffer.toString('utf-8'),
  }));
};

// POST /upload: one or more bank statements (multipart field `files`) → one MoneyWiz CSV, with
// the processing summary in the X-Categorize-Summary header. Accounts and banks come from the
// statements themselves; `bank` and `account` query parameters are ignored.
app.post(
  '/upload',
  (req: Request, res: Response, next: NextFunction) =>
    upload(req, res, (error: unknown) => {
      if (!error) return next();
      // Limits (MulterError) and malformed multipart bodies are the client's: a JSON 400, never
      // the default HTML error page. Only the error code is logged.
      const code = (error as { code?: string }).code ?? 'malformed';
      console.error(`upload rejected: ${code}`);
      res.status(400).json({
        error:
          error instanceof multer.MulterError
            ? `Upload rejected: ${error.message}.`
            : 'Upload rejected: the multipart body could not be read.',
      });
    }),
  (async (req: Request, res: Response) => {
    try {
      const files = uploadedFiles(req);
      if (files.length === 0) {
        res.status(400).json({ error: 'No file uploaded.' });
        return;
      }
      const result = await categorizeFiles(files, deps);
      logSummary(result.summary);
      res.setHeader(SUMMARY_HEADER, encodeSummary(result.summary));
      if (!result.ok) {
        res
          .status(400)
          .json({ error: 'No statement could be processed.', summary: result.summary });
        return;
      }
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="money-wiz.csv"');
      res.send(result.csv);
    } catch (error) {
      console.error('Error processing upload:', (error as Error).message);
      res.status(500).json({ error: 'Internal server error.' });
    }
  }) as RequestHandler,
);

app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

app.listen(PORT, () => {
  console.log(`Server running on port: ${PORT}`);
  sourceStatus(deps.sources).forEach((line) => console.log(line));
});
