const fs = require('fs');
const path = require('path');
const PizZip = require('pizzip');
const Docxtemplater = require('docxtemplater');
const mammoth = require('mammoth');
const ExcelJS = require('exceljs');

// Extract placeholders in {placeholder} format from text
function extractPlaceholders(text) {
  const regex = /\{([^{}]+)\}/g;
  const found = new Set();
  let match;
  while ((match = regex.exec(text)) !== null) {
    found.add(match[1].trim());
  }
  return [...found];
}

async function extractFromDocx(filePath) {
  const content = fs.readFileSync(filePath, 'binary');
  const zip = new PizZip(content);

  // Extract raw XML to find all placeholders
  let allText = '';
  const xmlFiles = ['word/document.xml', 'word/header1.xml', 'word/header2.xml', 'word/footer1.xml', 'word/footer2.xml'];

  for (const xmlFile of xmlFiles) {
    try {
      const xmlContent = zip.file(xmlFile);
      if (xmlContent) {
        allText += xmlContent.asText() + '\n';
      }
    } catch (e) {
      // File not present, skip
    }
  }

  // Also extract with mammoth for human-readable text
  let plainText = '';
  try {
    const result = await mammoth.extractRawText({ path: filePath });
    plainText = result.value;
  } catch (e) {
    // fallback to xml text extraction
  }

  const xmlPlaceholders = extractPlaceholders(allText);
  const textPlaceholders = extractPlaceholders(plainText);
  const allPlaceholders = [...new Set([...xmlPlaceholders, ...textPlaceholders])];

  return allPlaceholders;
}

async function extractFromXlsx(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const allText = [];
  workbook.eachSheet((sheet) => {
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value && typeof cell.value === 'string') {
          allText.push(cell.value);
        }
      });
    });
  });

  return extractPlaceholders(allText.join('\n'));
}

async function extractFromPdf(filePath) {
  // PDF placeholder extraction - look for AcroForm fields or text patterns
  // For now return empty array; PDF editing support is limited
  return [];
}

async function extractPlaceholdersFromFile(filePath, fileType) {
  try {
    switch (fileType) {
      case 'docx':
      case 'doc':
        return await extractFromDocx(filePath);
      case 'xlsx':
      case 'xls':
        return await extractFromXlsx(filePath);
      case 'pdf':
        return await extractFromPdf(filePath);
      default:
        return [];
    }
  } catch (err) {
    console.error('Error extracting placeholders:', err.message);
    return [];
  }
}

async function getDocxPreviewHtml(filePath) {
  try {
    const result = await mammoth.convertToHtml({ path: filePath }, {
      styleMap: [
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
      ]
    });
    return result.value;
  } catch (e) {
    return '<p>Не удалось загрузить предпросмотр</p>';
  }
}

async function getXlsxPreviewData(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const sheets = [];
  workbook.eachSheet((sheet, sheetId) => {
    const rows = [];
    let maxCols = 0;
    sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      if (rowNumber > 50) return; // limit preview to 50 rows
      const cells = [];
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        if (colNumber > 20) return; // limit to 20 cols
        cells.push({
          value: cell.text || '',
          isPlaceholder: /\{[^{}]+\}/.test(cell.text || '')
        });
        maxCols = Math.max(maxCols, colNumber);
      });
      rows.push(cells);
    });
    sheets.push({ name: sheet.name, rows, maxCols });
  });

  return sheets;
}

module.exports = {
  extractPlaceholdersFromFile,
  extractPlaceholders,
  getDocxPreviewHtml,
  getXlsxPreviewData
};
