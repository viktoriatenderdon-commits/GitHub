const { getMe, getEntityFields, getEntity, batchRequest } = require('./vibe');

const ENTITY_MAP = {
  deal: 'deals',
  deals: 'deals',
  contact: 'contacts',
  contacts: 'contacts',
  company: 'companies',
  companies: 'companies',
};

const ENTITY_LABELS = {
  deal: 'Сделка',
  contact: 'Контакт',
  company: 'Компания',
};

function normalizeEntity(type) {
  const t = (type || '').toLowerCase();
  if (t.includes('deal') || t === 'deals') return 'deal';
  if (t.includes('contact') || t === 'contacts') return 'contact';
  if (t.includes('company') || t === 'companies') return 'company';
  return t;
}

function entityToApi(entityType) {
  return ENTITY_MAP[normalizeEntity(entityType)] || `${entityType}s`;
}

function parsePlacementContext(query) {
  const placement = query.placement || '';
  let entityType = null;
  let entityId = null;

  if (query.placement_options) {
    try {
      const opts = JSON.parse(query.placement_options);
      entityId = opts.ID || opts.id || opts.entityId || null;
    } catch {
      /* ignore */
    }
  }

  if (placement.includes('DEAL')) entityType = 'deal';
  else if (placement.includes('CONTACT')) entityType = 'contact';
  else if (placement.includes('COMPANY')) entityType = 'company';
  else if (placement.includes('LEAD')) entityType = 'lead';

  return { placement, entityType, entityId };
}

async function loadCrmFields(req) {
  const [deals, contacts, companies] = await Promise.all([
    getEntityFields(req, 'deals').catch(() => ({ data: {} })),
    getEntityFields(req, 'contacts').catch(() => ({ data: {} })),
    getEntityFields(req, 'companies').catch(() => ({ data: {} })),
  ]);

  const formatFields = (data, entityType) =>
    Object.entries(data || {})
      .filter(([, meta]) => meta && !meta.isReadOnly)
      .map(([code, meta]) => ({
        code,
        label: meta.listLabel || meta.title || meta.formLabel || code,
        type: meta.type || 'string',
        entityType,
        entityLabel: ENTITY_LABELS[entityType],
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ru'));

  return {
    deal: formatFields(deals.data, 'deal'),
    contact: formatFields(contacts.data, 'contact'),
    company: formatFields(companies.data, 'company'),
  };
}

async function loadEntityData(req, entityType, entityId) {
  const apiEntity = entityToApi(entityType);
  const res = await getEntity(req, apiEntity, entityId);
  return res.data || res;
}

async function loadRelatedEntities(req, deal) {
  const commands = {};
  if (deal.contactId) commands.contact = { method: 'GET', path: `/contacts/${deal.contactId}` };
  if (deal.companyId) commands.company = { method: 'GET', path: `/companies/${deal.companyId}` };

  if (!Object.keys(commands).length) return {};

  const batch = await batchRequest(req, commands);
  const result = {};
  if (batch.data?.contact?.data) result.contact = batch.data.contact.data;
  if (batch.data?.company?.data) result.company = batch.data.company.data;
  return result;
}

async function buildCrmContext(req, entityType, entityId) {
  if (!entityType || !entityId) return { entities: {}, flat: {} };

  const normalized = normalizeEntity(entityType);
  const primary = await loadEntityData(req, normalized, entityId);
  const entities = { [normalized]: primary };
  const flat = {};

  const addFields = (type, data) => {
    if (!data) return;
    for (const [k, v] of Object.entries(data)) {
      if (v != null && typeof v !== 'object') {
        flat[`${type}.${k}`] = String(v);
        flat[k] = flat[k] || String(v);
      }
    }
  };

  addFields(normalized, primary);

  if (normalized === 'deal') {
    const related = await loadRelatedEntities(req, primary);
    if (related.contact) {
      entities.contact = related.contact;
      addFields('contact', related.contact);
    }
    if (related.company) {
      entities.company = related.company;
      addFields('company', related.company);
    }
  }

  return { entities, flat };
}

function applyMappings(flatCrm, mappings, manualOverrides = {}) {
  const result = { ...flatCrm, ...manualOverrides };

  for (const m of mappings) {
    if (m.auto_fill) {
      const key = `${m.entity_type}.${m.field_code}`;
      const val = flatCrm[key] ?? flatCrm[m.field_code] ?? m.default_value ?? '';
      result[m.placeholder] = manualOverrides[m.placeholder] ?? val;
    } else {
      result[m.placeholder] = manualOverrides[m.placeholder] ?? m.default_value ?? '';
    }
  }

  return result;
}

module.exports = {
  ENTITY_LABELS,
  normalizeEntity,
  entityToApi,
  parsePlacementContext,
  loadCrmFields,
  loadEntityData,
  buildCrmContext,
  applyMappings,
  getMe,
};
