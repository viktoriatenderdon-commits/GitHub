const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { getDB } = require('../db/database');
const { optionalAuth } = require('../middleware/auth');
const { extractPlaceholdersFromFile, getDocxPreviewHtml, getXlsxPreviewData } = require('../services/templateProcessor');

const uploadsDir = path.join(__dirname, '..', '..', 'uploads');

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uuidv4()}${ext}`);
  }
});

const ALLOWED_EXTENSIONS = ['.docx', '.doc', '.xlsx', '.xls', '.pdf'];

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_EXTENSIONS.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Неподдерживаемый формат. Допустимые: ${ALLOWED_EXTENSIONS.join(', ')}`));
    }
  }
});

// GET /api/templates - list all templates
router.get('/', optionalAuth, (req, res) => {
  const db = getDB();
  const templates = db.prepare('SELECT * FROM templates ORDER BY created_at DESC').all();
  res.json({ success: true, data: templates });
});

// POST /api/templates/upload - upload a new template
router.post('/upload', optionalAuth, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Файл не загружен' });
    }

    const { name, description, entity_type = 'deal' } = req.body;
    const ext = path.extname(req.file.originalname).toLowerCase().replace('.', '');
    const id = uuidv4();
    const db = getDB();

    // Extract placeholders
    const placeholders = await extractPlaceholdersFromFile(req.file.path, ext);

    db.prepare(`
      INSERT INTO templates (id, name, description, file_type, file_path, original_name, file_size, entity_type, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      name || req.file.originalname,
      description || '',
      ext,
      req.file.path,
      req.file.originalname,
      req.file.size,
      entity_type,
      req.user?.bitrixUserId || 'system'
    );

    // Auto-create field entries for detected placeholders
    const insertField = db.prepare(`
      INSERT INTO template_fields (id, template_id, placeholder, label, source_type, entity_type, crm_field, sort_order)
      VALUES (?, ?, ?, ?, 'crm', ?, '', ?)
    `);

    const insertAll = db.transaction((phs) => {
      phs.forEach((ph, idx) => {
        insertField.run(uuidv4(), id, ph, ph, entity_type, idx);
      });
    });

    insertAll(placeholders);

    const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(id);
    const fields = db.prepare('SELECT * FROM template_fields WHERE template_id = ? ORDER BY sort_order').all(id);

    res.json({ success: true, data: { template, fields, placeholdersFound: placeholders.length } });
  } catch (err) {
    console.error('Upload error:', err);
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({ error: err.message || 'Ошибка загрузки файла' });
  }
});

// GET /api/templates/:id - get template details
router.get('/:id', optionalAuth, (req, res) => {
  const db = getDB();
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  if (!template) return res.status(404).json({ error: 'Шаблон не найден' });

  const fields = db.prepare('SELECT * FROM template_fields WHERE template_id = ? ORDER BY sort_order').all(req.params.id);
  res.json({ success: true, data: { template, fields } });
});

// PATCH /api/templates/:id - update template metadata
router.patch('/:id', optionalAuth, (req, res) => {
  const db = getDB();
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  if (!template) return res.status(404).json({ error: 'Шаблон не найден' });

  const { name, description, entity_type } = req.body;

  db.prepare(`
    UPDATE templates SET
      name = COALESCE(?, name),
      description = COALESCE(?, description),
      entity_type = COALESCE(?, entity_type),
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(name || null, description !== undefined ? description : null, entity_type || null, req.params.id);

  const updated = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  res.json({ success: true, data: updated });
});

// DELETE /api/templates/:id - delete template
router.delete('/:id', optionalAuth, (req, res) => {
  const db = getDB();
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  if (!template) return res.status(404).json({ error: 'Шаблон не найден' });

  // Delete file
  if (template.file_path && fs.existsSync(template.file_path)) {
    fs.unlinkSync(template.file_path);
  }

  db.prepare('DELETE FROM templates WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// GET /api/templates/:id/download - download original template
router.get('/:id/download', optionalAuth, (req, res) => {
  const db = getDB();
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  if (!template) return res.status(404).json({ error: 'Шаблон не найден' });

  if (!fs.existsSync(template.file_path)) {
    return res.status(404).json({ error: 'Файл шаблона не найден' });
  }

  res.download(template.file_path, template.original_name);
});

// GET /api/templates/:id/preview - get template preview (HTML for docx, data for xlsx)
router.get('/:id/preview', optionalAuth, async (req, res) => {
  const db = getDB();
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  if (!template) return res.status(404).json({ error: 'Шаблон не найден' });

  try {
    if (template.file_type === 'docx' || template.file_type === 'doc') {
      const html = await getDocxPreviewHtml(template.file_path);
      res.json({ success: true, data: { type: 'html', content: html } });
    } else if (template.file_type === 'xlsx' || template.file_type === 'xls') {
      const sheets = await getXlsxPreviewData(template.file_path);
      res.json({ success: true, data: { type: 'xlsx', sheets } });
    } else {
      res.json({ success: true, data: { type: 'unsupported', content: '' } });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/templates/:id/rescan - re-scan template for placeholders
router.post('/:id/rescan', optionalAuth, async (req, res) => {
  const db = getDB();
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  if (!template) return res.status(404).json({ error: 'Шаблон не найден' });

  const existing = db.prepare('SELECT placeholder FROM template_fields WHERE template_id = ?').all(template.id);
  const existingSet = new Set(existing.map(f => f.placeholder));

  const placeholders = await extractPlaceholdersFromFile(template.file_path, template.file_type);
  const newPlaceholders = placeholders.filter(p => !existingSet.has(p));

  const insertField = db.prepare(`
    INSERT INTO template_fields (id, template_id, placeholder, label, source_type, entity_type, crm_field, sort_order)
    VALUES (?, ?, ?, ?, 'crm', ?, '', ?)
  `);

  const currentCount = existing.length;
  const insertAll = db.transaction((phs) => {
    phs.forEach((ph, idx) => {
      insertField.run(uuidv4(), template.id, ph, ph, template.entity_type, currentCount + idx);
    });
  });

  insertAll(newPlaceholders);

  const fields = db.prepare('SELECT * FROM template_fields WHERE template_id = ? ORDER BY sort_order').all(template.id);
  res.json({ success: true, data: { fields, newPlaceholders: newPlaceholders.length } });
});

module.exports = router;
