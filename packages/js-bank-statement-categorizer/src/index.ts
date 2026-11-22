import express, { Request, Response, RequestHandler } from 'express';
import multer from 'multer';
import * as fs from 'fs';
import * as path from 'path';
import cors from 'cors';
import { categorizeStatementData } from './categorizer';
import { configDirFrom, dataDirFrom } from './files';
import { loadSources, sourceStatus } from './pipeline';
import { generateMoneyWizCSV } from './money-wiz-file-generator';
import { isBank, STATEMENT_PARSERS } from 'js-bank-statement-core';

const app = express();
const upload = multer({ dest: 'uploads/' });
const PORT = process.env.PORT || 8000;

app.use(cors());
app.use(express.json());

app.post('/upload', upload.single('file'), (async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }

    const filePath = path.join('uploads', req.file.filename);
    const text = fs.readFileSync(filePath, 'utf-8');
    fs.unlinkSync(filePath);

    const bank = ((req.query.bank as string) || 'asb').toLowerCase();
    const account = (req.query.account as string) ?? '';

    if (!isBank(bank)) {
      res.status(400).json({ error: `Unsupported bank: ${bank}` });
      return;
    }

    const parsed = STATEMENT_PARSERS[bank](text);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const categorizedData = await categorizeStatementData(parsed.transactions, bank);
    const csv = generateMoneyWizCSV(categorizedData, account);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="money-wiz.csv"');
    res.send(csv);
    return;
  } catch (error) {
    console.error('Error processing file:', error);
    res.status(500).json({ error: 'Internal server error.' });
    return;
  }
}) as RequestHandler);

app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

app.listen(PORT, () => {
  console.log(`Server running on port: ${PORT}`);
  // The pipeline is not used by /upload yet (stage 3); this shows what it would load.
  const sources = loadSources(
    configDirFrom(process.env.CONFIG_DIR),
    dataDirFrom(process.env.DATA_DIR),
  );
  sourceStatus(sources).forEach((line) => console.log(line));
});
