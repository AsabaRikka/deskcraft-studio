/**
 * Office Document (Word .docx & Excel .xlsx/.xls/.csv) Parser & Writer
 * Powers in-browser preview & live editing for common office formats.
 */
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx';

const MAX_SHEET_ROWS = 1200;
const MAX_SHEET_COLS = 60;

export function isDocxExt(ext) {
  return String(ext || '').toLowerCase() === '.docx';
}

export function isSpreadsheetExt(ext) {
  return ['.xlsx', '.xls', '.xlsm', '.ods', '.csv', '.tsv'].includes(String(ext || '').toLowerCase());
}

/**
 * Parse a Word (.docx) or Excel (.xlsx/.xls/.csv) Buffer for preview & editing.
 */
export async function parseOfficeBuffer(buffer, ext) {
  const lower = String(ext || '').toLowerCase();

  if (lower === '.docx') {
    const [htmlRes, textRes] = await Promise.all([
      mammoth.convertToHtml({ buffer }),
      mammoth.extractRawText({ buffer }),
    ]);
    return {
      kind: 'docx',
      html: htmlRes.value || '',
      text: textRes.value || '',
    };
  }

  if (isSpreadsheetExt(lower)) {
    const wb =
      lower === '.csv' || lower === '.tsv'
        ? XLSX.read(buffer.toString('utf8').replace(/^\uFEFF/, ''), { type: 'string' })
        : XLSX.read(buffer, { type: 'buffer', codepage: 65001 });
    const sheets = wb.SheetNames.map((name) => {
      const ws = wb.Sheets[name];
      const rawRows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
      const truncated = rawRows.length > MAX_SHEET_ROWS;
      const sliced = rawRows.slice(0, MAX_SHEET_ROWS).map((r) =>
        (Array.isArray(r) ? r : []).slice(0, MAX_SHEET_COLS).map((cell) => String(cell ?? ''))
      );
      const colCount = Math.max(
        1,
        Math.min(
          MAX_SHEET_COLS,
          sliced.reduce((m, r) => Math.max(m, r.length), 0)
        )
      );
      const normalized = sliced.map((r) => {
        if (r.length >= colCount) return r;
        return [...r, ...Array(colCount - r.length).fill('')];
      });
      return {
        name,
        rows: normalized.length > 0 ? normalized : [['']],
        truncated,
      };
    });
    return {
      kind: 'sheet',
      sheets: sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [['']], truncated: false }],
    };
  }

  throw new Error(`不支持的办公文档格式: ${ext}`);
}

/**
 * Build a genuine .docx binary Buffer from edited plain/markdown-style text.
 */
export async function buildDocxBufferFromText(text) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  const children = lines.map((line) => {
    if (line.startsWith('### ')) {
      return new Paragraph({
        heading: HeadingLevel.HEADING_3,
        children: [new TextRun({ text: line.slice(4), bold: true })],
      });
    }
    if (line.startsWith('## ')) {
      return new Paragraph({
        heading: HeadingLevel.HEADING_2,
        children: [new TextRun({ text: line.slice(3), bold: true })],
      });
    }
    if (line.startsWith('# ')) {
      return new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun({ text: line.slice(2), bold: true })],
      });
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      return new Paragraph({
        bullet: { level: 0 },
        children: [new TextRun({ text: line.slice(2) })],
      });
    }
    return new Paragraph({
      children: [new TextRun({ text: line })],
    });
  });

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });
  return Packer.toBuffer(doc);
}

/**
 * Build a genuine .xlsx / .xls / .csv Buffer from edited sheet rows.
 */
export function buildSheetBufferFromData(sheets, ext) {
  const lower = String(ext || '').toLowerCase();
  const wb = XLSX.utils.book_new();
  const list = Array.isArray(sheets) && sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [['']] }];
  for (const s of list) {
    const ws = XLSX.utils.aoa_to_sheet(Array.isArray(s.rows) ? s.rows : [['']]);
    const cleanName = String(s.name || 'Sheet1').replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Sheet1';
    XLSX.utils.book_append_sheet(wb, ws, cleanName);
  }
  if (lower === '.csv') {
    const csvStr = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]);
    return Buffer.from('\uFEFF' + csvStr, 'utf8');
  }
  if (lower === '.tsv') {
    const tsvStr = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]], { FS: '\t' });
    return Buffer.from('\uFEFF' + tsvStr, 'utf8');
  }
  const bookType = lower === '.xls' ? 'biff8' : lower === '.ods' ? 'ods' : 'xlsx';
  return XLSX.write(wb, { type: 'buffer', bookType });
}
