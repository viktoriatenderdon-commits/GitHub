const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { getDB } = require('../db/database');
const { optionalAuth } = require('../middleware/auth');

// GET /api/fields/:templateId - get all field mappings for a template
router.get('/:templateId', optionalAuth, (req, res) => {
  const db = getDB();
  const fields = db.prepare(
    'SELECT * FROM template_fields WHERE template_id = ? ORDER BY sort_order'
  ).all(req.params.templateId);
  res.json({ success: true, data: fields });
});

// POST /api/fields/:templateId - create a new field mapping
router.post('/:templateId', optionalAuth, (req, res) => {
  const db = getDB();
  const template = db.prepare('SELECT id FROM templates WHERE id = ?').get(req.params.templateId);
  if (!template) return res.status(404).json({ error: 'Шаблон не найден' });

  const { placeholder, label, source_type = 'crm', entity_type = 'deal', crm_field = '', default_value = '' } = req.body;
  if (!placeholder) return res.status(400).json({ error: 'Поле placeholder обязательно' });

  const count = db.prepare('SELECT COUNT(*) as c FROM template_fields WHERE template_id = ?').get(req.params.templateId);
  const id = uuidv4();

  db.prepare(`
    INSERT INTO template_fields (id, template_id, placeholder, label, source_type, entity_type, crm_field, default_value, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.params.templateId, placeholder, label || placeholder, source_type, entity_type, crm_field, default_value, count.c);

  const field = db.prepare('SELECT * FROM template_fields WHERE id = ?').get(id);
  res.json({ success: true, data: field });
});

// PATCH /api/fields/:templateId/:fieldId - update a field mapping
router.patch('/:templateId/:fieldId', optionalAuth, (req, res) => {
  const db = getDB();
  const field = db.prepare(
    'SELECT * FROM template_fields WHERE id = ? AND template_id = ?'
  ).get(req.params.fieldId, req.params.templateId);

  if (!field) return res.status(404).json({ error: 'Поле не найдено' });

  const { placeholder, label, source_type, entity_type, crm_field, default_value, sort_order } = req.body;

  db.prepare(`
    UPDATE template_fields SET
      placeholder = COALESCE(?, placeholder),
      label = COALESCE(?, label),
      source_type = COALESCE(?, source_type),
      entity_type = COALESCE(?, entity_type),
      crm_field = COALESCE(?, crm_field),
      default_value = COALESCE(?, default_value),
      sort_order = COALESCE(?, sort_order)
    WHERE id = ?
  `).run(
    placeholder || null,
    label !== undefined ? label : null,
    source_type || null,
    entity_type || null,
    crm_field !== undefined ? crm_field : null,
    default_value !== undefined ? default_value : null,
    sort_order !== undefined ? sort_order : null,
    req.params.fieldId
  );

  const updated = db.prepare('SELECT * FROM template_fields WHERE id = ?').get(req.params.fieldId);
  res.json({ success: true, data: updated });
});

// DELETE /api/fields/:templateId/:fieldId - delete a field mapping
router.delete('/:templateId/:fieldId', optionalAuth, (req, res) => {
  const db = getDB();
  const field = db.prepare(
    'SELECT * FROM template_fields WHERE id = ? AND template_id = ?'
  ).get(req.params.fieldId, req.params.templateId);

  if (!field) return res.status(404).json({ error: 'Поле не найдено' });

  db.prepare('DELETE FROM template_fields WHERE id = ?').run(req.params.fieldId);
  res.json({ success: true });
});

// POST /api/fields/:templateId/reorder - reorder fields
router.post('/:templateId/reorder', optionalAuth, (req, res) => {
  const db = getDB();
  const { order } = req.body; // array of field ids in new order

  if (!Array.isArray(order)) return res.status(400).json({ error: 'order must be an array' });

  const update = db.prepare('UPDATE template_fields SET sort_order = ? WHERE id = ? AND template_id = ?');
  const reorderAll = db.transaction((ids) => {
    ids.forEach((id, idx) => update.run(idx, id, req.params.templateId));
  });

  reorderAll(order);
  const fields = db.prepare('SELECT * FROM template_fields WHERE template_id = ? ORDER BY sort_order').all(req.params.templateId);
  res.json({ success: true, data: fields });
});

// POST /api/fields/:templateId/bulk-update - update multiple fields at once
router.post('/:templateId/bulk-update', optionalAuth, (req, res) => {
  const db = getDB();
  const { fields } = req.body;

  if (!Array.isArray(fields)) return res.status(400).json({ error: 'fields must be an array' });

  const update = db.prepare(`
    UPDATE template_fields SET
      label = COALESCE(?, label),
      source_type = COALESCE(?, source_type),
      entity_type = COALESCE(?, entity_type),
      crm_field = COALESCE(?, crm_field),
      default_value = COALESCE(?, default_value)
    WHERE id = ? AND template_id = ?
  `);

  const updateAll = db.transaction((flds) => {
    flds.forEach(f => {
      update.run(
        f.label !== undefined ? f.label : null,
        f.source_type || null,
        f.entity_type || null,
        f.crm_field !== undefined ? f.crm_field : null,
        f.default_value !== undefined ? f.default_value : null,
        f.id,
        req.params.templateId
      );
    });
  });

  updateAll(fields);

  const updated = db.prepare('SELECT * FROM template_fields WHERE template_id = ? ORDER BY sort_order').all(req.params.templateId);
  res.json({ success: true, data: updated });
});

module.exports = router;
