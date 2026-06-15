const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { getDB } = require('../db/database');
const { optionalAuth } = require('../middleware/auth');
const { generateDocument, buildDataObject, getMimeType } = require('../services/documentGenerator');
const { getEntityData, getDealWithRelations } = require('../services/vibeCodeApi');
const { formatFieldValue } = require('../services/documentGenerator');

const generatedDir = path.join(__dirname, '..', '..', 'generated');

// GET /api/documents - list generated documents
router.get('/', optionalAuth, (req, res) => {
  const db = getDB();
  const docs = db.prepare('SELECT * FROM generated_documents ORDER BY created_at DESC LIMIT 100').all();
  res.json({ success: true, data: docs });
});

// POST /api/documents/generate - generate a document from a template
router.post('/generate', optionalAuth, async (req, res) => {
  const { template_id, entity_type, entity_id, manual_values = {} } = req.body;

  if (!template_id) return res.status(400).json({ error: 'template_id обязателен' });

  const db = getDB();
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(template_id);
  if (!template) return res.status(404).json({ error: 'Шаблон не найден' });

  const fieldMappings = db.prepare(
    'SELECT * FROM template_fields WHERE template_id = ? ORDER BY sort_order'
  ).all(template_id);

  // Collect entity data
  const entityDataMap = {};

  if (entity_type && entity_id && req.sessionToken) {
    try {
      if (entity_type === 'deal') {
        // For deals, also fetch related contact and company
        const { deal, contact, company } = await getDealWithRelations(entity_id, req.sessionToken);
        if (deal) entityDataMap.deal = deal;
        if (contact) entityDataMap.contact = contact;
        if (company) entityDataMap.company = company;
      } else {
        const data = await getEntityData(entity_type, entity_id, req.sessionToken);
        if (data) entityDataMap[entity_type] = data;
      }
    } catch (err) {
      console.error('CRM fetch error:', err.message);
    }
  }

  // Apply manual overrides
  const dataObject = buildDataObject(fieldMappings, entityDataMap);

  // Manual values override everything
  for (const [key, val] of Object.entries(manual_values)) {
    if (val !== undefined && val !== null) {
      dataObject[key] = String(val);
    }
  }

  try {
    const { buffer, outputType } = await generateDocument(template.file_path, template.file_type, dataObject);

    const docId = uuidv4();
    const outputFileName = `${docId}.${outputType}`;
    const outputPath = path.join(generatedDir, outputFileName);
    fs.writeFileSync(outputPath, buffer);

    let entityTitle = '';
    if (entity_id) {
      if (entityDataMap.deal) {
        entityTitle = entityDataMap.deal.TITLE || `Сделка #${entity_id}`;
      } else if (entityDataMap.contact) {
        const c = entityDataMap.contact;
        entityTitle = [c.LAST_NAME, c.NAME, c.SECOND_NAME].filter(Boolean).join(' ') || `Контакт #${entity_id}`;
      } else if (entityDataMap.company) {
        entityTitle = entityDataMap.company.TITLE || `Компания #${entity_id}`;
      }
    }

    db.prepare(`
      INSERT INTO generated_documents (id, template_id, template_name, entity_type, entity_id, entity_title, file_path, original_file_type, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      docId,
      template.id,
      template.name,
      entity_type || '',
      entity_id || '',
      entityTitle,
      outputPath,
      template.file_type,
      req.user?.bitrixUserId || 'system'
    );

    // Return as download
    const mime = getMimeType(outputType);
    const safeTemplateName = template.name.replace(/[^а-яёa-z0-9_\-\s]/gi, '_');
    const downloadName = `${safeTemplateName}_${entityTitle || 'документ'}.${outputType}`;

    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`);
    res.setHeader('X-Document-Id', docId);
    res.send(buffer);
  } catch (err) {
    console.error('Generation error:', err);
    res.status(500).json({ error: `Ошибка генерации: ${err.message}` });
  }
});

// POST /api/documents/preview - preview field values without generating
router.post('/preview', optionalAuth, async (req, res) => {
  const { template_id, entity_type, entity_id } = req.body;

  if (!template_id) return res.status(400).json({ error: 'template_id обязателен' });

  const db = getDB();
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(template_id);
  if (!template) return res.status(404).json({ error: 'Шаблон не найден' });

  const fieldMappings = db.prepare(
    'SELECT * FROM template_fields WHERE template_id = ? ORDER BY sort_order'
  ).all(template_id);

  const entityDataMap = {};

  if (entity_type && entity_id && req.sessionToken) {
    try {
      if (entity_type === 'deal') {
        const { deal, contact, company } = await getDealWithRelations(entity_id, req.sessionToken);
        if (deal) entityDataMap.deal = deal;
        if (contact) entityDataMap.contact = contact;
        if (company) entityDataMap.company = company;
      } else {
        const data = await getEntityData(entity_type, entity_id, req.sessionToken);
        if (data) entityDataMap[entity_type] = data;
      }
    } catch (err) {
      console.error('CRM fetch error:', err.message);
    }
  }

  const dataObject = buildDataObject(fieldMappings, entityDataMap);

  const preview = fieldMappings.map(f => ({
    placeholder: f.placeholder,
    label: f.label,
    value: dataObject[f.placeholder] || '',
    source: f.source_type === 'manual' ? 'manual' : (dataObject[f.placeholder] ? 'crm' : 'empty')
  }));

  res.json({ success: true, data: preview });
});

// GET /api/documents/:id - get document details
router.get('/:id', optionalAuth, (req, res) => {
  const db = getDB();
  const doc = db.prepare('SELECT * FROM generated_documents WHERE id = ?').get(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Документ не найден' });
  res.json({ success: true, data: doc });
});

// GET /api/documents/:id/download - download generated document
router.get('/:id/download', optionalAuth, (req, res) => {
  const db = getDB();
  const doc = db.prepare('SELECT * FROM generated_documents WHERE id = ?').get(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Документ не найден' });

  if (!fs.existsSync(doc.file_path)) {
    return res.status(404).json({ error: 'Файл документа не найден' });
  }

  const ext = path.extname(doc.file_path).replace('.', '');
  const mime = getMimeType(ext);
  const downloadName = `${doc.template_name}_${doc.entity_title || 'документ'}.${ext}`;

  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`);
  res.sendFile(doc.file_path);
});

// DELETE /api/documents/:id - delete generated document
router.delete('/:id', optionalAuth, (req, res) => {
  const db = getDB();
  const doc = db.prepare('SELECT * FROM generated_documents WHERE id = ?').get(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Документ не найден' });

  if (fs.existsSync(doc.file_path)) {
    fs.unlinkSync(doc.file_path);
  }

  db.prepare('DELETE FROM generated_documents WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

module.exports = router;
