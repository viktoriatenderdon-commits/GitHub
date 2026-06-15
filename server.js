const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const mime = require('mime-types');

const { initDb, TEMPLATES_DIR } = require('./src/db');
const {
  getMe,
  parsePlacementContext,
  loadCrmFields,
  buildCrmContext,
  applyMappings,
  ENTITY_LABELS,
} = require('./src/crm');
const { getBearer } = require('./src/vibe');
const { extractPlaceholders, generateDocument } = require('./src/documents');

const PORT = process.env.PORT || 3000;
const VIBE_API_KEY = process.env.VIBE_API_KEY;

const db = initDb();
const app = express();

app.use(express.json({ limit: '10mb' }));

const upload = multer({
  storage: multer.diskStorage({
    destination: TEMPLATES_DIR,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).slice(1).toLowerCase();
      cb(null, `${uuidv4()}.${ext || 'bin'}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).slice(1).toLowerCase();
    if (['doc', 'docx', 'xls', 'xlsx', 'pdf'].includes(ext)) cb(null, true);
    else cb(new Error('Допустимые форматы: doc, docx, xls, xlsx, pdf'));
  },
});

function requireAuth(req, res, next) {
  const bearer = getBearer(req);
  if (!bearer && !req.headers['x-vibe-user-id']) {
    return res.status(401).json({
      success: false,
      error: 'Требуется авторизация через Битрикс24. Откройте приложение из портала.',
    });
  }
  next();
}

async function resolveUser(req) {
  const portalId = req.headers['x-vibe-portal-id'] || 'default';
  const userId = req.headers['x-vibe-user-id'] || '0';
  let userName = '';
  const encoded = req.headers['x-vibe-user-name-encoded'];
  if (encoded) {
    try { userName = decodeURIComponent(encoded); } catch { userName = encoded; }
  }

  let me = null;
  try {
    me = await getMe(req);
  } catch {
    /* gateway may not have full session on health checks */
  }

  return {
    portalId: me?.data?.portalId || portalId,
    userId: me?.data?.currentUser?.bitrixUserId || userId,
    userName,
    portal: me?.data?.portal || '',
    me,
  };
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'b24-doc-constructor' });
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    const placement = parsePlacementContext(req.query);
    res.json({ success: true, data: { ...user, placement } });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

app.get('/api/crm/fields', requireAuth, async (req, res) => {
  try {
    const fields = await loadCrmFields(req);
    res.json({ success: true, data: fields });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message, code: err.code });
  }
});

app.get('/api/crm/context', requireAuth, async (req, res) => {
  try {
    const { entityType, entityId } = req.query;
    const context = await buildCrmContext(req, entityType, entityId);
    res.json({ success: true, data: context });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

app.get('/api/templates', requireAuth, async (req, res) => {
  const user = await resolveUser(req);
  const rows = db.prepare(
    'SELECT * FROM templates WHERE portal_id = ? ORDER BY updated_at DESC'
  ).all(user.portalId);

  const mappings = db.prepare('SELECT * FROM field_mappings').all();
  const byTemplate = mappings.reduce((acc, m) => {
    (acc[m.template_id] ||= []).push(m);
    return acc;
  }, {});

  res.json({
    success: true,
    data: rows.map((t) => ({
      ...t,
      placeholders: JSON.parse(t.placeholders || '[]'),
      mappings: byTemplate[t.id] || [],
    })),
  });
});

app.get('/api/templates/:id', requireAuth, async (req, res) => {
  const user = await resolveUser(req);
  const row = db.prepare('SELECT * FROM templates WHERE id = ? AND portal_id = ?').get(req.params.id, user.portalId);
  if (!row) return res.status(404).json({ success: false, error: 'Шаблон не найден' });

  const mappings = db.prepare('SELECT * FROM field_mappings WHERE template_id = ?').all(row.id);
  res.json({
    success: true,
    data: { ...row, placeholders: JSON.parse(row.placeholders || '[]'), mappings },
  });
});

app.post('/api/templates', requireAuth, upload.single('file'), async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!req.file) return res.status(400).json({ success: false, error: 'Файл не загружен' });

    const ext = path.extname(req.file.originalname).slice(1).toLowerCase();
    const placeholders = await extractPlaceholders(req.file.path, ext);
    const now = new Date().toISOString();
    const id = uuidv4();

    db.prepare(`
      INSERT INTO templates (id, portal_id, user_id, name, description, file_name, file_type, file_path, placeholders, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      user.portalId,
      user.userId,
      req.body.name || req.file.originalname,
      req.body.description || '',
      req.file.originalname,
      ext,
      req.file.path,
      JSON.stringify(placeholders),
      now,
      now,
    );

    res.json({
      success: true,
      data: { id, placeholders, name: req.body.name || req.file.originalname },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/templates/:id', requireAuth, async (req, res) => {
  const user = await resolveUser(req);
  const row = db.prepare('SELECT * FROM templates WHERE id = ? AND portal_id = ?').get(req.params.id, user.portalId);
  if (!row) return res.status(404).json({ success: false, error: 'Шаблон не найден' });

  const { name, description } = req.body;
  db.prepare('UPDATE templates SET name = ?, description = ?, updated_at = ? WHERE id = ?')
    .run(name ?? row.name, description ?? row.description, new Date().toISOString(), row.id);

  res.json({ success: true });
});

app.delete('/api/templates/:id', requireAuth, async (req, res) => {
  const user = await resolveUser(req);
  const row = db.prepare('SELECT * FROM templates WHERE id = ? AND portal_id = ?').get(req.params.id, user.portalId);
  if (!row) return res.status(404).json({ success: false, error: 'Шаблон не найден' });

  if (fs.existsSync(row.file_path)) fs.unlinkSync(row.file_path);
  db.prepare('DELETE FROM field_mappings WHERE template_id = ?').run(row.id);
  db.prepare('DELETE FROM templates WHERE id = ?').run(row.id);
  res.json({ success: true });
});

app.put('/api/templates/:id/mappings', requireAuth, async (req, res) => {
  const user = await resolveUser(req);
  const row = db.prepare('SELECT * FROM templates WHERE id = ? AND portal_id = ?').get(req.params.id, user.portalId);
  if (!row) return res.status(404).json({ success: false, error: 'Шаблон не найден' });

  const mappings = req.body.mappings || [];
  db.prepare('DELETE FROM field_mappings WHERE template_id = ?').run(row.id);

  const insert = db.prepare(`
    INSERT INTO field_mappings (id, template_id, placeholder, entity_type, field_code, field_label, auto_fill, default_value)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const m of mappings) {
    insert.run(
      uuidv4(),
      row.id,
      m.placeholder,
      m.entity_type,
      m.field_code,
      m.field_label || '',
      m.auto_fill ? 1 : 0,
      m.default_value || '',
    );
  }

  db.prepare('UPDATE templates SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
  res.json({ success: true });
});

app.post('/api/templates/:id/generate', requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    const row = db.prepare('SELECT * FROM templates WHERE id = ? AND portal_id = ?').get(req.params.id, user.portalId);
    if (!row) return res.status(404).json({ success: false, error: 'Шаблон не найден' });

    const mappings = db.prepare('SELECT * FROM field_mappings WHERE template_id = ?').all(row.id);
    const { entityType, entityId, manualValues = {} } = req.body;

    const crm = await buildCrmContext(req, entityType, entityId);
    const flat = applyMappings(crm.flat, mappings, manualValues);

    const { buffer, mime: mimeType } = await generateDocument(row.file_path, row.file_type, flat, mappings);

    const outName = `${path.parse(row.file_name).name}_filled.${row.file_type}`;
    const outPath = path.join(TEMPLATES_DIR, `${uuidv4()}_${outName}`);
    fs.writeFileSync(outPath, buffer);

    const docId = uuidv4();
    db.prepare(`
      INSERT INTO generated_docs (id, template_id, portal_id, user_id, entity_type, entity_id, file_name, file_path, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(docId, row.id, user.portalId, user.userId, entityType || '', entityId || '', outName, outPath, new Date().toISOString());

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(outName)}`);
    res.send(buffer);
  } catch (err) {
    console.error('Generate error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/templates/:id/preview-data', requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    const row = db.prepare('SELECT * FROM templates WHERE id = ? AND portal_id = ?').get(req.params.id, user.portalId);
    if (!row) return res.status(404).json({ success: false, error: 'Шаблон не найден' });

    const mappings = db.prepare('SELECT * FROM field_mappings WHERE template_id = ?').all(row.id);
    const { entityType, entityId } = req.query;
    const crm = await buildCrmContext(req, entityType, entityId);
    const flat = applyMappings(crm.flat, mappings);

    const preview = mappings.map((m) => ({
      placeholder: m.placeholder,
      entity_type: m.entity_type,
      field_code: m.field_code,
      field_label: m.field_label,
      auto_fill: !!m.auto_fill,
      value: flat[m.placeholder] || '',
    }));

    res.json({ success: true, data: { preview, entities: crm.entities, entityLabels: ENTITY_LABELS } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const distPath = path.join(__dirname, 'dist');
const publicPath = path.join(__dirname, 'public');

if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
} else if (fs.existsSync(publicPath)) {
  app.use(express.static(publicPath));
}

app.get('*', (req, res) => {
  const index = fs.existsSync(path.join(distPath, 'index.html'))
    ? path.join(distPath, 'index.html')
    : path.join(publicPath, 'index.html');
  if (fs.existsSync(index)) res.sendFile(index);
  else res.status(404).send('Frontend not built');
});

app.listen(PORT, () => {
  console.log(`B24 Doc Constructor running on port ${PORT}`);
  if (!VIBE_API_KEY) console.warn('WARNING: VIBE_API_KEY not set');
});
