import { vibeFetch } from './vibe.js';

export const ENTITY_PATHS = {
  deal: '/v1/deals',
  company: '/v1/companies',
  contact: '/v1/contacts',
};

export const ENTITY_LABELS = {
  deal: 'Сделка',
  company: 'Компания',
  contact: 'Контакт',
};

const fieldsCache = new Map(); // `${portal}:${entity}` -> { ts, fields }
const FIELDS_TTL = 10 * 60 * 1000;

// The Vibe entity API uses camelCase field names (title, amount, companyId…).
// Curated fallback list (camelCase) used only when /fields is unavailable.
const FALLBACK_FIELDS = {
  deal: [
    ['title', 'Название сделки'],
    ['amount', 'Сумма'],
    ['currency', 'Валюта'],
    ['stageId', 'Стадия'],
    ['begindate', 'Дата начала'],
    ['closedAt', 'Дата завершения'],
    ['comments', 'Комментарий'],
    ['id', 'ID'],
  ],
  company: [
    ['title', 'Название компании'],
    ['id', 'ID'],
  ],
  contact: [
    ['name', 'Имя'],
    ['lastName', 'Фамилия'],
    ['secondName', 'Отчество'],
    ['post', 'Должность'],
    ['id', 'ID'],
  ],
};

// Human labels for common camelCase base fields that lack a label in /fields.
const BASE_LABELS = {
  id: 'ID',
  title: 'Название',
  amount: 'Сумма',
  currency: 'Валюта',
  stageId: 'Стадия',
  categoryId: 'Направление',
  comments: 'Комментарий',
  begindate: 'Дата начала',
  closedAt: 'Дата завершения',
  createdAt: 'Дата создания',
  name: 'Имя',
  lastName: 'Фамилия',
  secondName: 'Отчество',
  post: 'Должность',
  companyId: 'ID компании',
  contactId: 'ID контакта',
  assignedById: 'Ответственный',
};

// Field types that do not stringify cleanly into a document — hide from palette.
const SKIP_TYPES = new Set(['file', 'address', 'location']);

export async function getEntityFields(bearer, entity, portal = '') {
  const path = ENTITY_PATHS[entity];
  if (!path) return [];
  const cacheKey = `${portal}:${entity}`;
  const cached = fieldsCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < FIELDS_TTL) return cached.fields;

  let fields = [];
  try {
    const { ok, json } = await vibeFetch(bearer, `${path}/fields`);
    // Entity API shape: { data: { fields: {...}, relations, products } }.
    const raw = ok ? json.data?.fields || json.fields || json.data || json : null;
    if (raw && typeof raw === 'object') {
      fields = Object.entries(raw)
        .filter(([, def]) => def && typeof def === 'object' && 'type' in def)
        .filter(([, def]) => !SKIP_TYPES.has(def.type) && !/^rest_/.test(def.type))
        .map(([name, def]) => ({
          name,
          label: def.label || def.title || def.formLabel || BASE_LABELS[name] || name,
          type: def.type || 'string',
        }))
        .filter((f) => !/^utm/i.test(f.name));
      // Stable order: known base fields first, then the rest alphabetically by label.
      const baseOrder = Object.keys(BASE_LABELS);
      fields.sort((a, b) => {
        const ai = baseOrder.indexOf(a.name);
        const bi = baseOrder.indexOf(b.name);
        if (ai !== -1 || bi !== -1) return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
        return a.label.localeCompare(b.label, 'ru');
      });
    }
  } catch (err) {
    console.error('[crm] fields fetch failed:', entity, err.message);
  }

  if (!fields.length) {
    fields = FALLBACK_FIELDS[entity].map(([name, label]) => ({ name, label, type: 'string' }));
  }
  fieldsCache.set(cacheKey, { ts: Date.now(), fields });
  return fields;
}

function pickId(obj, ...keys) {
  for (const k of keys) {
    if (obj[k] != null && obj[k] !== '' && obj[k] !== '0') return obj[k];
  }
  return null;
}

async function fetchEntity(bearer, entity, id) {
  const path = ENTITY_PATHS[entity];
  if (!path || !id) return null;
  const { ok, json } = await vibeFetch(bearer, `${path}/${id}`);
  if (!ok) return null;
  return json.data || json.item || json || null;
}

// Resolve the primary entity plus any linked entities so a deal-bound
// template can also output {{company.*}} and {{contact.*}}.
export async function resolveEntityBundle(bearer, entity, id) {
  const bundle = { deal: null, company: null, contact: null };
  const primary = await fetchEntity(bearer, entity, id);
  if (!primary) return bundle;
  bundle[entity] = primary;

  if (entity === 'deal') {
    const companyId = pickId(primary, 'companyId', 'COMPANY_ID');
    const contactId = pickId(primary, 'contactId', 'CONTACT_ID');
    const [company, contact] = await Promise.all([
      companyId ? fetchEntity(bearer, 'company', companyId) : null,
      contactId ? fetchEntity(bearer, 'contact', contactId) : null,
    ]);
    bundle.company = company;
    bundle.contact = contact;
  } else if (entity === 'company') {
    // best-effort: contacts linked to a company are not always 1:1; skip auto contact
  }
  return bundle;
}

function getFieldValue(obj, fieldName) {
  if (!obj) return '';
  if (obj[fieldName] != null) return obj[fieldName];
  // case-insensitive lookup
  const lower = fieldName.toLowerCase();
  for (const key of Object.keys(obj)) {
    if (key.toLowerCase() === lower) return obj[key];
  }
  return '';
}

export function formatValue(value) {
  if (value == null) return '';
  if (Array.isArray(value)) {
    return value
      .map((v) => {
        if (v && typeof v === 'object') return v.VALUE ?? v.value ?? JSON.stringify(v);
        return v;
      })
      .join(', ');
  }
  if (typeof value === 'object') {
    return value.VALUE ?? value.value ?? value.TITLE ?? value.title ?? JSON.stringify(value);
  }
  return String(value);
}

// Build a flat token->value map from a resolved entity bundle.
export function buildValueMap(bundle, fields, manualValues = {}) {
  const map = {};
  for (const f of fields) {
    const token = `${f.entity}.${f.fieldName}`;
    if (f.source === 'manual') {
      map[token] = manualValues[token] ?? f.defaultValue ?? '';
    } else {
      const obj = bundle[f.entity];
      const raw = getFieldValue(obj, f.fieldName);
      map[token] = formatValue(raw) || f.defaultValue || '';
    }
  }
  return map;
}
