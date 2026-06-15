const fs = require('fs');
const path = require('path');
const PizZip = require('pizzip');
const Docxtemplater = require('docxtemplater');
const ExcelJS = require('exceljs');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const PLACEHOLDER_RE = /\{\{([^{}]+)\}\}/g;

function extractPlaceholdersFromText(text) {
  const found = new Set();
  let match;
  while ((match = PLACEHOLDER_RE.exec(text)) !== null) {
    found.add(match[1].trim());
  }
  return [...found];
}

async function extractPlaceholders(filePath, fileType) {
  const ext = fileType.toLowerCase();

  if (ext === 'docx' || ext === 'doc') {
    const content = fs.readFileSync(filePath, 'binary');
    const zip = new PizZip(content);
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      delimiters: { start: '{{', end: '}}' },
    });
    const text = doc.getFullText();
    return extractPlaceholdersFromText(text);
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const texts = [];
    workbook.eachSheet((sheet) => {
      sheet.eachRow((row) => {
        row.eachCell((cell) => {
          if (cell.value != null) texts.push(String(cell.value));
        });
      });
    });
    return extractPlaceholdersFromText(texts.join(' '));
  }

  if (ext === 'pdf') {
    const bytes = fs.readFileSync(filePath);
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const texts = [];
    for (let i = 0; i < pdf.getPageCount(); i++) {
      // pdf-lib doesn't extract text; scan raw bytes for {{...}} patterns
      const pageBytes = bytes.toString('latin1');
      extractPlaceholdersFromText(pageBytes).forEach((p) => texts.push(p));
    }
    return [...new Set(texts)];
  }

  return [];
}

function resolveValue(data, key) {
  if (data[key] != null && data[key] !== '') return String(data[key]);
  const parts = key.split('.');
  if (parts.length === 2) {
    const [entity, field] = parts;
    const bucket = data[entity] || data[`${entity}Data`];
    if (bucket && bucket[field] != null) return String(bucket[field]);
  }
  return '';
}

function buildDataObject(flatData, mappings) {
  const result = { ...flatData };
  for (const m of mappings) {
    const val = flatData[m.placeholder] ?? flatData[`${m.entity_type}.${m.field_code}`] ?? m.default_value ?? '';
    result[m.placeholder] = val;
    if (!result[m.entity_type]) result[m.entity_type] = {};
    result[m.entity_type][m.field_code] = val;
  }
  return result;
}

async function generateDocx(templatePath, data) {
  const content = fs.readFileSync(templatePath, 'binary');
  const zip = new PizZip(content);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: '{{', end: '}}' },
  });
  doc.render(data);
  return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function generateXlsx(templatePath, data) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(templatePath);
  workbook.eachSheet((sheet) => {
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (typeof cell.value === 'string') {
          cell.value = cell.value.replace(PLACEHOLDER_RE, (_, key) => resolveValue(data, key.trim()));
        }
      });
    });
  });
  return workbook.xlsx.writeBuffer();
}

async function generatePdf(templatePath, data) {
  const bytes = fs.readFileSync(templatePath);
  const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();

  // Overlay filled values as annotations list on last page for simple PDFs
  // For PDFs with {{placeholders}} in metadata, add text overlays
  const entries = Object.entries(data).filter(([k]) => !k.includes('Data') && typeof data[k] !== 'object');
  if (entries.length && pages.length) {
    const page = pages[pages.length - 1];
    const { height } = page.getSize();
    let y = height - 40;
    page.drawText('Заполненные поля:', { x: 40, y, size: 10, font, color: rgb(0.2, 0.2, 0.2) });
    y -= 16;
    for (const [key, val] of entries.slice(0, 30)) {
      if (!val) continue;
      const line = `${key}: ${String(val).slice(0, 80)}`;
      page.drawText(line, { x: 40, y, size: 8, font, color: rgb(0.3, 0.3, 0.3) });
      y -= 12;
      if (y < 40) break;
    }
  }

  return Buffer.from(await pdfDoc.save());
}

async function generateDocument(templatePath, fileType, flatData, mappings) {
  const data = buildDataObject(flatData, mappings);
  const ext = fileType.toLowerCase();

  if (ext === 'docx' || ext === 'doc') {
    return { buffer: await generateDocx(templatePath, data), mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  }
  if (ext === 'xlsx' || ext === 'xls') {
    return { buffer: await generateXlsx(templatePath, data), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  }
  if (ext === 'pdf') {
    return { buffer: await generatePdf(templatePath, data), mime: 'application/pdf' };
  }

  throw new Error(`Неподдерживаемый формат: ${fileType}`);
}

module.exports = {
  extractPlaceholders,
  extractPlaceholdersFromText,
  generateDocument,
  buildDataObject,
  resolveValue,
};
