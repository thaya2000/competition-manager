/**
 * Builds tests/fixtures/import-sample.xlsx from tests/fixtures/import-sample.csv (bilingual headers,
 * real date cells for some rows) and tests/fixtures/import-500.xlsx (500 generated rows for the
 * "500 rows under a minute" check). Run: pnpm tsx scripts/make-import-fixture.ts
 */
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import Papa from "papaparse";

const dir = path.join(process.cwd(), "tests", "fixtures");
const HEADERS: Record<string, string> = {
  firstName: "First name\nமுதல் பெயர்",
  lastName: "Last name\nகடைசி பெயர்",
  firstNameTa: "First name (Tamil)\nமுதல் பெயர் (தமிழ்)",
  lastNameTa: "Last name (Tamil)\nகடைசி பெயர் (தமிழ்)",
  dateOfBirth: "Date of birth\nபிறந்த திகதி",
  school: "School\nபாடசாலை",
  grade: "Grade\nவகுப்பு",
  category: "Age category\nவயதுப் பிரிவு",
  competitions: "Competitions\nபோட்டிகள்",
  phone: "Phone\nதொலைபேசி",
  guardianName: "Guardian name\nபாதுகாவலர் பெயர்",
};

async function write(file: string, rows: Record<string, string>[]) {
  const keys = Object.keys(HEADERS);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Participants");
  ws.addRow(keys.map((k) => HEADERS[k]));
  for (const r of rows) {
    const iso = /^\d{4}-\d{2}-\d{2}$/.exec(r.dateOfBirth ?? "");
    ws.addRow(keys.map((k) => (k === "dateOfBirth" && iso ? new Date(`${r.dateOfBirth}T00:00:00Z`) : (r[k] ?? ""))));
  }
  ws.getColumn(5).numFmt = "yyyy-mm-dd";
  ws.getColumn(10).numFmt = "@";
  await wb.xlsx.writeFile(path.join(dir, file));
  console.log(`wrote tests/fixtures/${file} (${rows.length} rows)`);
}

async function main() {
  const csv = fs.readFileSync(path.join(dir, "import-sample.csv"), "utf8");
  const parsed = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  await write("import-sample.xlsx", parsed.data);

  const cats = [
    { code: "U10", comps: ["SPEECH", "RECITATION", "ESSAY"], yob: [2016, 2019] },
    { code: "JR", comps: ["SPEECH", "RECITATION", "ESSAY"], yob: [2011, 2015] },
    { code: "SR", comps: ["SPEECH", "DEBATE", "ESSAY"], yob: [2006, 2010] },
  ];
  const rows: Record<string, string>[] = [];
  for (let i = 0; i < 500; i++) {
    const c = cats[i % cats.length];
    const year = c.yob[0] + (i % (c.yob[1] - c.yob[0] + 1));
    const month = String((i % 12) + 1).padStart(2, "0");
    const day = String((i % 27) + 1).padStart(2, "0");
    rows.push({
      firstName: `Student${i}`,
      lastName: `Family${i % 97}`,
      dateOfBirth: `${year}-${month}-${day}`,
      school: `School ${i % 12}`,
      grade: `Grade ${(i % 12) + 1}`,
      category: c.code,
      competitions: c.comps.slice(0, 1 + (i % 2)).join(";"),
      phone: `07${String(10000000 + i).slice(0, 8)}`,
      guardianName: `Guardian ${i}`,
    });
  }
  await write("import-500.xlsx", rows);
}

void main();
