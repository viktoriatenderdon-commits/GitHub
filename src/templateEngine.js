const fs = require("fs/promises");
const path = require("path");
const mammoth = require("mammoth");
const XLSX = require("xlsx");
const pdfParse = require("pdf-parse");
const PizZip = require("pizzip");
const Docxtemplater = require("docxtemplater");

const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

function getExtension(filename = "") {
  return path.extname(filename).replace(".", "").toLowerCase();
}

function collectPlaceholders(text = "") {
  const seen = new Set();
  for (const match of text.matchAll(PLACEHOLDER_REGEX)) {
    seen.add(match[1]);
  }
  return [...seen];
}

function replacePlaceholders(text, values) {
  return text.replace(PLACEHOLDER_REGEX, (_, key) => {
    const value = values[key];
    if (value === null || value === undefined) return "";
    return String(value);
  });
}

function toFlatStringMap(values) {
  return Object.entries(values || {}).reduce((acc, [key, value]) => {
    acc[key] = value === null || value === undefined ? "" : String(value);
    return acc;
  }, {});
}

async function extractTemplateText(filePath) {
  const buffer = await fs.readFile(filePath);
  const extension = getExtension(filePath);

  if (extension === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    return result.value || "";
  }

  if (extension === "xlsx" || extension === "xls") {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const lines = [];
    workbook.SheetNames.forEach((sheetName) => {
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        header: 1,
        raw: false,
      });
      rows.forEach((row) => lines.push(row.join(" | ")));
    });
    return lines.join("\n");
  }

  if (extension === "pdf") {
    const parsed = await pdfParse(buffer);
    return parsed.text || "";
  }

  return "";
}

async function buildTemplateMetadata(filePath) {
  const text = await extractTemplateText(filePath);
  const placeholders = collectPlaceholders(text);
  return {
    extractedText: text.slice(0, 12000),
    placeholders,
  };
}

async function generateDocumentFromTemplate({ templatePath, outputBasePath, data }) {
  const extension = getExtension(templatePath);
  const mapped = toFlatStringMap(data);

  if (extension === "docx") {
    const outputPath = `${outputBasePath}.docx`;
    const source = await fs.readFile(templatePath);
    const zip = new PizZip(source);
    const doc = new Docxtemplater(zip, {
      delimiters: { start: "{{", end: "}}" },
      paragraphLoop: true,
      linebreaks: true,
    });
    doc.render(mapped);
    const generated = doc.getZip().generate({ type: "nodebuffer" });
    await fs.writeFile(outputPath, generated);
    return {
      outputPath,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: "docx",
    };
  }

  if (extension === "xlsx" || extension === "xls") {
    const outputPath = `${outputBasePath}.${extension}`;
    const source = await fs.readFile(templatePath);
    const workbook = XLSX.read(source, { type: "buffer" });
    workbook.SheetNames.forEach((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      const range = XLSX.utils.decode_range(sheet["!ref"] || "A1:A1");
      for (let row = range.s.r; row <= range.e.r; row += 1) {
        for (let col = range.s.c; col <= range.e.c; col += 1) {
          const address = XLSX.utils.encode_cell({ r: row, c: col });
          const cell = sheet[address];
          if (cell && typeof cell.v === "string") {
            cell.v = replacePlaceholders(cell.v, mapped);
            cell.w = cell.v;
          }
        }
      }
    });

    XLSX.writeFile(workbook, outputPath, {
      bookType: extension === "xls" ? "biff8" : "xlsx",
    });

    return {
      outputPath,
      mimeType:
        extension === "xls"
          ? "application/vnd.ms-excel"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extension,
    };
  }

  const fallback = {
    format: extension,
    warning:
      "Автоматическая генерация поддерживает DOCX/XLS/XLSX. Для DOC/PDF сохранены данные для ручного редактирования.",
    values: mapped,
  };
  const outputPath = `${outputBasePath}.json`;
  await fs.writeFile(outputPath, JSON.stringify(fallback, null, 2), "utf8");
  return {
    outputPath,
    mimeType: "application/json",
    extension: "json",
  };
}

module.exports = {
  getExtension,
  buildTemplateMetadata,
  generateDocumentFromTemplate,
};
