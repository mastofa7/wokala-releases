// قراءة جدول CSV أو Excel لشاشة «البيانات».
const MAX_ROWS = 5000;

export function parseCsv(text) {
  const source = String(text).replace(/^﻿/, '');
  const first = source.split('\n', 1)[0];
  const sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [[]]; let cell = ''; let quoted = false;
  for (let i = 0; i < source.length && rows.length <= MAX_ROWS + 1; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell);
  return rows.filter((r) => r.some((x) => x.trim()));
}

export async function readSheet(data, name) {
  let rows;
  if (/\.xlsx$/i.test(name)) {
    const ExcelJS = (await import('exceljs')).default;
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(data);
    const sheet = book.worksheets[0];
    if (!sheet) throw new Error('الملف مفيهوش جداول.');
    rows = [];
    sheet.eachRow((row) => { if (rows.length <= MAX_ROWS) rows.push(Array.from({ length: row.cellCount }, (_, i) => String(row.getCell(i + 1).text ?? ''))); });
  } else rows = parseCsv(data.toString('utf8'));
  if (rows.length < 2) throw new Error('الجدول محتاج صف عناوين وصف بيانات على الأقل.');
  const width = Math.min(Math.max(...rows.slice(0, 50).map((r) => r.length)), 40);
  const fit = (r) => Array.from({ length: width }, (_, i) => r[i] ?? '');
  return { header: fit(rows[0]), rows: rows.slice(1, MAX_ROWS + 1).map(fit), truncated: rows.length > MAX_ROWS + 1 };
}
