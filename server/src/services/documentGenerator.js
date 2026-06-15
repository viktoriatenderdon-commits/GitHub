const fs = require('fs');
const path = require('path');
const PizZip = require('pizzip');
const Docxtemplater = require('docxtemplater');
const ExcelJS = require('exceljs');

// Format a CRM field value for display
function formatFieldValue(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) {
    return value
      .map(v => (typeof v === 'object' ? v.VALUE || v.value || JSON.stringify(v) : String(v)))
      .filter(Boolean)
      .join(', ');
  }
  if (typeof value === 'object') {
    return value.VALUE || value.value || value.TITLE || value.title || JSON.stringify(value);
  }
  return String(value);
}

// Build a flat data object from field mappings + entity data
function buildDataObject(fieldMappings, entityDataMap) {
  const data = {};

  for (const field of fieldMappings) {
    const { placeholder, source_type, entity_type, crm_field, default_value } = field;

    if (source_type === 'manual' || source_type === 'static') {
      data[placeholder] = default_value || '';
      continue;
    }

    // source_type === 'crm'
    const entityData = entityDataMap[entity_type] || {};
    let value = '';

    if (crm_field && entityData[crm_field] !== undefined) {
      value = formatFieldValue(entityData[crm_field]);
    } else if (default_value) {
      value = default_value;
    }

    data[placeholder] = value;
  }

  return data;
}

async function fillDocxTemplate(templatePath, data) {
  const content = fs.readFileSync(templatePath, 'binary');
  const zip = new PizZip(content);

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    errorLogging: false,
    nullGetter: () => ''
  });

  doc.render(data);

  const buf = doc.getZip().generate({
    type: 'nodebuffer',
    compression: 'DEFLATE'
  });

  return buf;
}

async function fillXlsxTemplate(templatePath, data) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(templatePath);

  workbook.eachSheet((sheet) => {
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value && typeof cell.value === 'string') {
          let newValue = cell.value;
          for (const [key, val] of Object.entries(data)) {
            newValue = newValue.replace(new RegExp(`\\{${key}\\}`, 'g'), val);
          }
          if (newValue !== cell.value) {
            cell.value = newValue;
          }
        }
      });
    });
  });

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

async function generateDocument(templatePath, fileType, data) {
  switch (fileType) {
    case 'docx':
    case 'doc':
      return { buffer: await fillDocxTemplate(templatePath, data), outputType: 'docx' };
    case 'xlsx':
    case 'xls':
      return { buffer: await fillXlsxTemplate(templatePath, data), outputType: 'xlsx' };
    case 'pdf':
      // PDFs are returned as-is (no server-side filling for complex PDFs)
      return { buffer: fs.readFileSync(templatePath), outputType: 'pdf' };
    default:
      throw new Error(`Unsupported file type: ${fileType}`);
  }
}

const MIME_TYPES = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  pdf: 'application/pdf'
};

function getMimeType(fileType) {
  return MIME_TYPES[fileType] || 'application/octet-stream';
}

module.exports = { generateDocument, buildDataObject, getMimeType, formatFieldValue };
