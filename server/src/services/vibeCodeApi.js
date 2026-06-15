const axios = require('axios');
const { VIBE_API_KEY, VIBE_API_BASE } = require('../middleware/auth');

function createApiClient(sessionToken) {
  const headers = {
    'X-Api-Key': VIBE_API_KEY,
    'Content-Type': 'application/json'
  };

  if (sessionToken) {
    headers['Authorization'] = `Bearer ${sessionToken}`;
  }

  return axios.create({
    baseURL: VIBE_API_BASE,
    headers,
    timeout: 15000
  });
}

async function getDealFields(sessionToken) {
  const client = createApiClient(sessionToken);
  const resp = await client.get('/v1/deals/fields');
  return resp.data?.data?.fields || {};
}

async function getContactFields(sessionToken) {
  const client = createApiClient(sessionToken);
  const resp = await client.get('/v1/contacts/fields');
  return resp.data?.data?.fields || {};
}

async function getCompanyFields(sessionToken) {
  const client = createApiClient(sessionToken);
  const resp = await client.get('/v1/companies/fields');
  return resp.data?.data?.fields || {};
}

async function getDeal(id, sessionToken) {
  const client = createApiClient(sessionToken);
  const resp = await client.get(`/v1/deals/${id}`);
  return resp.data?.data || null;
}

async function getContact(id, sessionToken) {
  const client = createApiClient(sessionToken);
  const resp = await client.get(`/v1/contacts/${id}`);
  return resp.data?.data || null;
}

async function getCompany(id, sessionToken) {
  const client = createApiClient(sessionToken);
  const resp = await client.get(`/v1/companies/${id}`);
  return resp.data?.data || null;
}

async function searchDeals(query, sessionToken, limit = 20) {
  const client = createApiClient(sessionToken);
  const resp = await client.post('/v1/deals/search', {
    filter: query ? { '%TITLE': query } : {},
    limit
  });
  return resp.data?.data || [];
}

async function searchContacts(query, sessionToken, limit = 20) {
  const client = createApiClient(sessionToken);
  const filter = {};
  if (query) {
    filter['%NAME'] = query;
  }
  const resp = await client.post('/v1/contacts/search', {
    filter,
    limit
  });
  return resp.data?.data || [];
}

async function searchCompanies(query, sessionToken, limit = 20) {
  const client = createApiClient(sessionToken);
  const filter = {};
  if (query) {
    filter['%TITLE'] = query;
  }
  const resp = await client.post('/v1/companies/search', {
    filter,
    limit
  });
  return resp.data?.data || [];
}

async function getEntityData(entityType, entityId, sessionToken) {
  switch (entityType) {
    case 'deal': return getDeal(entityId, sessionToken);
    case 'contact': return getContact(entityId, sessionToken);
    case 'company': return getCompany(entityId, sessionToken);
    default: throw new Error(`Unknown entity type: ${entityType}`);
  }
}

async function getEntityFields(entityType, sessionToken) {
  switch (entityType) {
    case 'deal': return getDealFields(sessionToken);
    case 'contact': return getContactFields(sessionToken);
    case 'company': return getCompanyFields(sessionToken);
    default: throw new Error(`Unknown entity type: ${entityType}`);
  }
}

// Batch fetch related entities for a deal (contact + company)
async function getDealWithRelations(dealId, sessionToken) {
  const client = createApiClient(sessionToken);

  const batchResp = await client.post('/v1/batch', {
    halt: 0,
    cmd: {
      deal: `GET /v1/deals/${dealId}`,
    }
  });

  const batchData = batchResp.data?.data?.result || {};
  const deal = batchData.deal?.data || null;

  if (!deal) return { deal: null, contact: null, company: null };

  const relatedCmds = {};
  if (deal.CONTACT_ID) relatedCmds.contact = `GET /v1/contacts/${deal.CONTACT_ID}`;
  if (deal.COMPANY_ID) relatedCmds.company = `GET /v1/companies/${deal.COMPANY_ID}`;

  let contact = null;
  let company = null;

  if (Object.keys(relatedCmds).length > 0) {
    const relatedResp = await client.post('/v1/batch', {
      halt: 0,
      cmd: relatedCmds
    });
    const related = relatedResp.data?.data?.result || {};
    contact = related.contact?.data || null;
    company = related.company?.data || null;
  }

  return { deal, contact, company };
}

module.exports = {
  createApiClient,
  getDealFields,
  getContactFields,
  getCompanyFields,
  getDeal,
  getContact,
  getCompany,
  searchDeals,
  searchContacts,
  searchCompanies,
  getEntityData,
  getEntityFields,
  getDealWithRelations
};
