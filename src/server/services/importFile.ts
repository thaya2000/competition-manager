import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import Papa from "papaparse";

export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 5000;

export type ParsedFile = {
  fileHash: string;
  headers: string[];
  rows: { line: number; cells: string[] }[];
};

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("").trim();
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
    if ("text" in v) return String(v.text).trim();
    if ("hyperlink" in v) return String(v.hyperlink);
    return "";
  }
  return String(v).trim();
}

const blank = (cells: string[]) => cells.every((c) => !c);

export async function parseImportFile(name: string, buf: Buffer): Promise<ParsedFile> {
  const fileHash = createHash("sha256").update(buf).digest("hex");
  const ext = name.toLowerCase().split(".").pop();
  let table: string[][];

  if (ext === "csv") {
    const text = new TextDecoder("utf-8").decode(buf);
    const res = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
    table = res.data.map((r) => r.map((c) => String(c ?? "").trim()));
  } else {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    table = [];
    if (ws) {
      const width = ws.columnCount;
      ws.eachRow({ includeEmpty: true }, (row, n) => {
        const cells: string[] = [];
        for (let c = 1; c <= width; c++) cells.push(cellText(row.getCell(c).value));
        table[n - 1] = cells;
      });
    }
  }

  const headerAt = table.findIndex((r) => r && !blank(r));
  if (headerAt < 0) return { fileHash, headers: [], rows: [] };
  const width = Math.max(...table.filter(Boolean).map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? "");
  const headers = pad(table[headerAt]);
  const rows: ParsedFile["rows"] = [];
  for (let i = headerAt + 1; i < table.length; i++) {
    const r = table[i];
    if (!r || blank(r)) continue;
    rows.push({ line: i + 1, cells: pad(r) });
  }
  return { fileHash, headers, rows };
}
