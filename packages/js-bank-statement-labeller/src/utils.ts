import * as xlsx from 'xlsx';
import * as path from 'path';
import * as fs from 'fs';
import { StatementParser } from 'js-bank-statement-core';

export type UnifiedRow = {
  Date: string;
  Amount: string;
  Payee: string;
  Memo: string;
  'Tran Type': string;
  Category: string;
};

export function createOutputDir(outputPath: string): void {
  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
}

// Write to a temp file in the same directory, then rename, so readers never see a partial file.
export function writeFileAtomic(filePath: string, content: string): void {
  const tempPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, content);
  fs.renameSync(tempPath, filePath);
}

// Convert ledger date M/DD/YY or M/D/YY (as parsed by xlsx from Money Wiz CSV) to YYYY/MM/DD
export function normalizeLedgerDate(dateStr: string): string {
  const parts = dateStr.split('/');
  if (parts.length === 3 && parts[2].length === 2 && parts[0].length <= 2) {
    const year = `20${parts[2]}`;
    const month = parts[0].padStart(2, '0');
    const day = parts[1].padStart(2, '0');
    return `${year}/${month}/${day}`;
  }
  return dateStr;
}

export function labelBankStatement({
  bankStatementPath,
  ledgerPath,
  outputPath,
  parseStatement,
}: {
  bankStatementPath: string;
  ledgerPath: string;
  outputPath: string;
  parseStatement: StatementParser;
}): { ok: true } | { ok: false; error: string } {
  const parsed = parseStatement(fs.readFileSync(bankStatementPath, 'utf-8'));
  if (!parsed.ok) {
    return { ok: false, error: `${bankStatementPath}: ${parsed.error}` };
  }

  const ledger: xlsx.WorkBook = xlsx.readFile(ledgerPath);
  const ledgerSheet = ledger.Sheets[ledger.SheetNames[0]];
  const ledgerData: Record<string, any>[] = xlsx.utils.sheet_to_json(ledgerSheet, { raw: false });

  const columnToCopy = 'Category';
  const bankTransfers = 'Transfers';

  // Empty cells are left out of each row object, so look for the column in any row.
  if (!ledgerData.some((row) => bankTransfers in row || columnToCopy in row)) {
    return {
      ok: false,
      error: `Neither column "${columnToCopy}" nor "${bankTransfers}" was found in ledger sheet.`,
    };
  }

  const rows: UnifiedRow[] = parsed.transactions.map((tx) => {
    const matchingRow = ledgerData.find(
      (ledgerRow) =>
        ledgerRow['Date'] &&
        normalizeLedgerDate(ledgerRow['Date']) === tx.Date &&
        String(ledgerRow['Amount'] ?? '').replace(/,/g, '') === tx.Amount.replace(/,/g, ''),
    );
    return {
      Date: tx.Date,
      Amount: tx.Amount,
      Payee: tx.Payee,
      Memo: tx.Memo,
      'Tran Type': tx['Tran Type'],
      Category: matchingRow ? matchingRow[columnToCopy] : '',
    };
  });

  const csv = xlsx.utils.sheet_to_csv(xlsx.utils.json_to_sheet(rows));

  createOutputDir(outputPath);
  writeFileAtomic(outputPath, `\uFEFF${csv}`);

  console.log(`Labelled file saved to ${outputPath}`);
  return { ok: true };
}
