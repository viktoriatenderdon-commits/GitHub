import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import HTMLtoDOCX from 'html-to-docx';
import ExcelJS from 'exceljs';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { replaceTokens } from './tokens.js';
import { UPLOADS_DIR } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT_PATH = path.join(__dirname, '..', 'assets', 'fonts', 'DejaVuSans.ttf');

let cachedFont = null;
function loadFontBytes() {
  if (cachedFont) return cachedFont;
  cachedFont = fs.readFileSync(FONT_PATH);
  return cachedFont;
}

// ---------- HTML -> plain paragraphs (for PDF rendering) ----------
function htmlToParagraphs(html) {
  if (!html) return [];
  let s = html;
  s = s.replace(/<\s*(br|\/p|\/div|\/h[1-6]|\/li)\s*>/gi, '\n');
  s = s.replace(/<\s*li[^>]*>/gi, '• ');
  s = s.replace(/<[^>]+>/g, '');
  s = s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return s
    .split('\n')
    .map((l) => l.trim())
    .filter((l, i, arr) => !(l === '' && arr[i - 1] === ''));
}

// ---------- DOCX ----------
export async function generateDocx(html) {
  const wrapped = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${html || ''}</body></html>`;
  const buffer = await HTMLtoDOCX(wrapped, null, {
    table: { row: { cantSplit: true } },
    footer: false,
    pageNumber: false,
    font: 'Times New Roman',
    fontSize: 24,
  });
  return Buffer.isBuffer(buffer) ? buffer : Buffer.from(await buffer.arrayBuffer());
}

// ---------- PDF from HTML ----------
export async function generatePdfFromHtml(html) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(loadFontBytes(), { subset: true });

  const pageW = 595.28;
  const pageH = 841.89; // A4
  const margin = 56;
  const fontSize = 11;
  const lineHeight = fontSize * 1.5;
  const maxWidth = pageW - margin * 2;

  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;

  const newPage = () => {
    page = doc.addPage([pageW, pageH]);
    y = pageH - margin;
  };

  const drawWrapped = (text) => {
    const words = text.split(/\s+/);
    let line = '';
    const flush = () => {
      if (y < margin + lineHeight) newPage();
      page.drawText(line, { x: margin, y, size: fontSize, font, color: rgb(0.1, 0.1, 0.12) });
      y -= lineHeight;
    };
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      const w = font.widthOfTextAtSize(test, fontSize);
      if (w > maxWidth && line) {
        flush();
        line = word;
      } else {
        line = test;
      }
    }
    if (line) flush();
  };

  const paragraphs = htmlToParagraphs(html);
  if (!paragraphs.length) paragraphs.push('');
  for (const p of paragraphs) {
    if (p === '') {
      y -= lineHeight * 0.6;
      if (y < margin) newPage();
    } else {
      drawWrapped(p);
    }
  }
  return Buffer.from(await doc.save());
}

// ---------- PDF overlay (uploaded PDF templates) ----------
export async function generatePdfOverlay(originalPath, placements, valueMap) {
  const bytes = fs.readFileSync(originalPath);
  const doc = await PDFDocument.load(bytes);
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(loadFontBytes(), { subset: true });
  const pages = doc.getPages();

  for (const pl of placements || []) {
    const pageIdx = Math.max(0, Math.min((pl.page || 1) - 1, pages.length - 1));
    const page = pages[pageIdx];
    const { height } = page.getSize();
    const token = `${pl.entity}.${pl.fieldName}`;
    const text = valueMap[token] != null ? String(valueMap[token]) : pl.text || '';
    if (!text) continue;
    const size = pl.size || 11;
    // pl.y is measured from the TOP in the editor; flip to PDF coords (from bottom).
    const yTop = pl.y || 0;
    page.drawText(text, {
      x: pl.x || 40,
      y: height - yTop - size,
      size,
      font,
      color: rgb(0.1, 0.1, 0.12),
    });
  }
  return Buffer.from(await doc.save());
}

// ---------- XLSX ----------
export async function generateXlsx(template, valueMap) {
  const workbook = new ExcelJS.Workbook();
  if (template.originalFile && fs.existsSync(path.join(UPLOADS_DIR, template.originalFile))) {
    await workbook.xlsx.readFile(path.join(UPLOADS_DIR, template.originalFile));
    workbook.eachSheet((sheet) => {
      sheet.eachRow((row) => {
        row.eachCell((cell) => {
          if (typeof cell.value === 'string') {
            cell.value = replaceTokens(cell.value, valueMap);
          }
        });
      });
    });
  } else {
    // Build from grid stored in content (array of rows of strings).
    const sheet = workbook.addWorksheet('Документ');
    const grid = Array.isArray(template.grid) ? template.grid : [];
    grid.forEach((rowArr, r) => {
      (rowArr || []).forEach((cellVal, c) => {
        sheet.getRow(r + 1).getCell(c + 1).value = replaceTokens(String(cellVal ?? ''), valueMap);
      });
    });
  }
  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}
