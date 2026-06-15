const VIBE_API = 'https://vibecode.bitrix24.tech/v1';

function getBearer(req) {
  const vibeAuth = req.headers['x-vibe-authorization'];
  if (vibeAuth && vibeAuth.startsWith('Bearer ')) {
    return vibeAuth.slice(7);
  }
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer vibe_session_')) {
    return auth.slice(7);
  }
  return null;
}

function getApiKey() {
  return process.env.VIBE_API_KEY || '';
}

async function vibeRequest(req, method, path, body = null, query = '') {
  const apiKey = getApiKey();
  const bearer = getBearer(req);
  const headers = { 'X-Api-Key': apiKey };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;

  const url = `${VIBE_API}${path}${query}`;
  const opts = { method, headers };
  if (body) {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }

  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Vibe API ${res.status}`);
    err.status = res.status;
    err.code = data?.error?.code;
    err.data = data;
    throw err;
  }
  return data;
}

async function getMe(req) {
  return vibeRequest(req, 'GET', '/me');
}

async function getEntityFields(req, entity) {
  return vibeRequest(req, 'GET', `/${entity}/fields`);
}

async function getEntity(req, entity, id, select) {
  const q = select ? `?select=${select}` : '';
  return vibeRequest(req, 'GET', `/${entity}/${id}${q}`);
}

async function searchEntities(req, entity, filter, select) {
  return vibeRequest(req, 'POST', `/${entity}/search`, { filter, select });
}

async function batchRequest(req, commands) {
  return vibeRequest(req, 'POST', '/batch', { commands });
}

module.exports = {
  VIBE_API,
  getBearer,
  getApiKey,
  vibeRequest,
  getMe,
  getEntityFields,
  getEntity,
  searchEntities,
  batchRequest,
};
