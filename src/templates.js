import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mammoth from 'mammoth';
import ExcelJS from 'exceljs';
import { PDFDocument } from 'pdf-lib';
import { templates } from './store.js';
import { UPLOADS_DIR } from './config.js';
import { ENTITY_PATHS } from './crm.js';
import { resolveEntityBundle, buildValueMap } from './crm.js';
import { extractTokens } from './tokens.js';
import {
  generateDocx,
  generatePdfFromHtml,
  generatePdfOverlay,
  generateXlsx,
} from './generate.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

export const router = express.Router();

function publicTemplate(t) {
  // Hide large original-file path internals but expose useful meta.
  const { ...rest } = t;
  return rest;
}

function saveOriginal(buffer, ext) {
  const name = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, name), buffer);
  return name;
}

// ---- list / get ----
router.get('/', (req, res) => {
  res.json({ items: templates.all().map(publicTemplate) });
});

router.get('/:id', (req, res) => {
  const t = templates.get(req.params.id);
  if (!t) return res.status(404).json({ error: 'not_found' });
  res.json(publicTemplate(t));
});

// ---- create (from in-app constructor) ----
router.post('/', (req, res) => {
  const { name, type = 'html', content = '', grid = null, fields = [], pdfPlacements = [] } = req.body || {};
  if (!name) return res.status(400).json({ error: 'name_required' });
  const rec = templates.insert({
    name,
    type,
    content,
    grid,
    fields,
    pdfPlacements,
    originalFile: null,
    pdfPages: null,
    ownerId: req.identity?.userId || null,
    ownerName: req.identity?.displayName || null,
  });
  res.json(publicTemplate(rec));
});

// ---- update ----
router.put('/:id', (req, res) => {
  const t = templates.get(req.params.id);
  if (!t) return res.status(404).json({ error: 'not_found' });
  const allowed = ['name', 'content', 'grid', 'fields', 'pdfPlacements', 'type'];
  const patch = {};
  for (const k of allowed) if (k in (req.body || {})) patch[k] = req.body[k];
  const updated = templates.update(req.params.id, patch);
  res.json(publicTemplate(updated));
});

// ---- delete ----
router.delete('/:id', (req, res) => {
  const t = templates.get(req.params.id);
  if (!t) return res.status(404).json({ error: 'not_found' });
  if (t.originalFile) {
    try {
      fs.unlinkSync(path.join(UPLOADS_DIR, t.originalFile));
    } catch {}
  }
  templates.remove(req.params.id);
  res.json({ ok: true });
});

// ---- upload (doc/docx/xlsx/pdf) ----
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'file_required' });
    const orig = req.file.originalname || 'document';
    const ext = (path.extname(orig) || '').toLowerCase();
    const name = req.body.name || orig.replace(/\.[^.]+$/, '');
    const buffer = req.file.buffer;

    let type = 'html';
    let content = '';
    let grid = null;
    let pdfPages = null;
    let originalFile = null;
    let warning = null;

    if (ext === '.docx') {
      type = 'docx';
      const result = await mammoth.convertToHtml({ buffer });
      content = result.value || '';
      originalFile = saveOriginal(buffer, ext);
    } else if (ext === '.doc') {
      type = 'docx';
      originalFile = saveOriginal(buffer, ext);
      try {
        const result = await mammoth.convertToHtml({ buffer });
        content = result.value || '';
      } catch {
        content = '';
        warning = 'Формат .doc не поддерживает автоматическое извлечение текста. Рекомендуем загрузить .docx. Документ сохранён, текст можно ввести вручную.';
      }
    } else if (ext === '.xlsx' || ext === '.xls') {
      type = 'xlsx';
      originalFile = saveOriginal(buffer, ext);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer);
      const sheet = wb.worksheets[0];
      grid = [];
      if (sheet) {
        const maxRow = Math.min(sheet.rowCount || 0, 200);
        const maxCol = Math.min(sheet.columnCount || 0, 30);
        for (let r = 1; r <= maxRow; r++) {
          const rowArr = [];
          for (let c = 1; c <= maxCol; c++) {
            const cell = sheet.getRow(r).getCell(c);
            let v = cell.value;
            if (v && typeof v === 'object') v = v.text || v.result || v.formula || '';
            rowArr.push(v == null ? '' : String(v));
          }
          grid.push(rowArr);
        }
      }
      if (!grid.length) grid = [['', '', '']];
    } else if (ext === '.pdf') {
      type = 'pdf';
      originalFile = saveOriginal(buffer, ext);
      try {
        const doc = await PDFDocument.load(buffer);
        pdfPages = doc.getPageCount();
      } catch {
        pdfPages = 1;
      }
    } else {
      return res.status(400).json({ error: 'unsupported_format', message: 'Поддерживаются: doc, docx, xls, xlsx, pdf' });
    }

    const rec = templates.insert({
      name,
      type,
      content,
      grid,
      fields: [],
      pdfPlacements: [],
      originalFile,
      pdfPages,
      ownerId: req.identity?.userId || null,
      ownerName: req.identity?.displayName || null,
    });
    res.json({ template: publicTemplate(rec), warning });
  } catch (err) {
    console.error('[upload] failed:', err);
    res.status(500).json({ error: 'upload_failed', message: err.message });
  }
});

// ---- download original ----
router.get('/:id/original', (req, res) => {
  const t = templates.get(req.params.id);
  if (!t || !t.originalFile) return res.status(404).json({ error: 'not_found' });
  const p = path.join(UPLOADS_DIR, t.originalFile);
  if (!fs.existsSync(p)) return res.status(404).json({ error: 'file_missing' });
  res.download(p, `${t.name}${path.extname(t.originalFile)}`);
});

function contentDisposition(filename) {
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="document"; filename*=UTF-8''${encoded}`;
}

// ---- generate filled document ----
router.post('/:id/generate', async (req, res) => {
  try {
    const t = templates.get(req.params.id);
    if (!t) return res.status(404).json({ error: 'not_found' });
    const { entity = 'deal', entityId, format, manualValues = {} } = req.body || {};

    // Auto-resolve linked CRM data when an entity id is given.
    let bundle = { deal: null, company: null, contact: null };
    if (entityId && ENTITY_PATHS[entity]) {
      bundle = await resolveEntityBundle(req.identity?.bearer, entity, entityId);
    }

    // Collect effective field defs: configured fields + auto-detected tokens.
    const detected = extractTokens(
      [t.content || '', JSON.stringify(t.grid || ''), JSON.stringify(t.pdfPlacements || '')].join('\n'),
    );
    const fieldMap = new Map();
    for (const f of t.fields || []) {
      fieldMap.set(`${f.entity}.${f.fieldName}`, {
        entity: f.entity,
        fieldName: f.fieldName,
        source: f.source || 'auto',
        defaultValue: f.defaultValue || '',
      });
    }
    for (const d of detected) {
      if (!fieldMap.has(d.token)) {
        fieldMap.set(d.token, { entity: d.entity, fieldName: d.fieldName, source: 'auto', defaultValue: '' });
      }
    }
    const effectiveFields = [...fieldMap.values()];
    const valueMap = buildValueMap(bundle, effectiveFields, manualValues);

    const outFormat = format || (t.type === 'xlsx' ? 'xlsx' : t.type === 'pdf' ? 'pdf' : 'docx');
    const safeName = (t.name || 'document').replace(/[\\/:*?"<>|]+/g, '_');

    if (t.type === 'pdf') {
      const p = t.originalFile ? path.join(UPLOADS_DIR, t.originalFile) : null;
      if (!p || !fs.existsSync(p)) return res.status(400).json({ error: 'pdf_missing' });
      const buf = await generatePdfOverlay(p, t.pdfPlacements || [], valueMap);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', contentDisposition(`${safeName}.pdf`));
      return res.send(buf);
    }

    if (t.type === 'xlsx') {
      const buf = await generateXlsx(t, valueMap);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', contentDisposition(`${safeName}.xlsx`));
      return res.send(buf);
    }

    // html/docx templates
    const { replaceTokens } = await import('./tokens.js');
    const filledHtml = replaceTokens(t.content || '', valueMap);

    if (outFormat === 'pdf') {
      const buf = await generatePdfFromHtml(filledHtml);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', contentDisposition(`${safeName}.pdf`));
      return res.send(buf);
    }
    if (outFormat === 'html') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', contentDisposition(`${safeName}.html`));
      return res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${filledHtml}</body></html>`);
    }
    const buf = await generateDocx(filledHtml);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', contentDisposition(`${safeName}.docx`));
    return res.send(buf);
  } catch (err) {
    console.error('[generate] failed:', err);
    res.status(500).json({ error: 'generate_failed', message: err.message });
  }
});
