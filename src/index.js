import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PORT } from './config.js';
import { resolveIdentity, vibeFetch } from './vibe.js';
import { getEntityFields, ENTITY_PATHS, ENTITY_LABELS } from './crm.js';
import { router as templatesRouter } from './templates.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const app = express();
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Health check (used by deploy healthcheck).
app.get('/health', (_req, res) => res.json({ ok: true, service: 'b24-docs', ts: Date.now() }));

// Identity middleware for API routes.
app.use('/api', async (req, res, next) => {
  try {
    req.identity = await resolveIdentity(req);
  } catch (err) {
    req.identity = { bearer: null, userId: null };
  }
  next();
});

app.get('/api/me', (req, res) => {
  const id = req.identity || {};
  res.json({
    userId: id.userId,
    displayName: id.displayName || '',
    role: id.role || 'MEMBER',
    portal: id.portal || null,
    authenticated: Boolean(id.userId),
  });
});

// Field catalog for the field palette.
app.get('/api/fields', async (req, res) => {
  const bearer = req.identity?.bearer;
  const portal = req.identity?.portal || '';
  const entities = Object.keys(ENTITY_PATHS);
  const out = {};
  await Promise.all(
    entities.map(async (e) => {
      out[e] = { label: ENTITY_LABELS[e], fields: await getEntityFields(bearer, e, portal) };
    }),
  );
  res.json(out);
});

// Search CRM entities to pick a record for generation.
app.get('/api/entities/:entity/search', async (req, res) => {
  const entity = req.params.entity;
  const p = ENTITY_PATHS[entity];
  if (!p) return res.status(400).json({ error: 'bad_entity' });
  const q = (req.query.q || '').toString().trim();
  const bearer = req.identity?.bearer;
  try {
    const select = entity === 'contact' ? 'id,name,lastName' : 'id,title';
    let query = `${p}?limit=20&select=${select}`;
    if (q) {
      if (/^\d+$/.test(q)) {
        query += `&filter[id]=${encodeURIComponent(q)}`;
      } else {
        const titleField = entity === 'contact' ? 'name' : 'title';
        query += `&filter[%25${titleField}]=${encodeURIComponent(q)}`;
      }
    }
    const { ok, json } = await vibeFetch(bearer, query);
    if (!ok) return res.json({ items: [] });
    const items = (json.data || json.items || []).map((it) => {
      const id = it.id || it.ID;
      let title;
      if (entity === 'contact') {
        title = [it.name || it.NAME, it.lastName || it.LAST_NAME].filter(Boolean).join(' ') || `Контакт #${id}`;
      } else {
        title = it.title || it.TITLE || `#${id}`;
      }
      return { id, title };
    });
    res.json({ items });
  } catch (err) {
    console.error('[search] failed:', err.message);
    res.json({ items: [] });
  }
});

app.use('/api/templates', templatesRouter);

// Static SPA.
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/health')) return next();
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => res.send('Client not built. Run npm run build:client.'));
}

app.listen(PORT, () => {
  console.log(`[b24-docs] listening on :${PORT}`);
});
