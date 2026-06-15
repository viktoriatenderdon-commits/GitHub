import { VIBE_API, VIBE_APP_KEY } from './config.js';

// In-process identity cache keyed by bearer (24h TTL per docs).
const identityCache = new Map();
const IDENTITY_TTL_MS = 60 * 60 * 1000; // 1h refresh window

function extractBearer(req) {
  const raw = req.headers['x-vibe-authorization'] || req.headers['authorization'] || '';
  return String(raw).replace(/^Bearer\s+/i, '').trim();
}

export async function resolveIdentity(req) {
  const bearer = extractBearer(req);
  const userIdHeader = req.headers['x-vibe-user-id'];
  const nameEnc = req.headers['x-vibe-user-name-encoded'];
  const role = req.headers['x-vibe-user-role'];
  let displayName = '';
  try {
    displayName = nameEnc ? decodeURIComponent(String(nameEnc)) : '';
  } catch {
    displayName = '';
  }

  const base = {
    bearer: bearer || null,
    userId: userIdHeader ? String(userIdHeader) : null,
    displayName,
    role: role ? String(role) : null,
    portal: null,
  };

  if (!bearer) return base;

  const cached = identityCache.get(bearer);
  if (cached && Date.now() - cached.ts < IDENTITY_TTL_MS) {
    return { ...base, ...cached.data, bearer };
  }

  try {
    const res = await fetch(`${VIBE_API}/v1/me`, {
      headers: { 'X-Api-Key': VIBE_APP_KEY, Authorization: `Bearer ${bearer}` },
    });
    if (res.ok) {
      const json = await res.json();
      const data = json.data || {};
      const resolved = {
        userId: data.currentUser?.bitrixUserId || base.userId,
        portal: data.portal || null,
        scopes: data.scopes || [],
      };
      identityCache.set(bearer, { ts: Date.now(), data: resolved });
      return { ...base, ...resolved, bearer };
    }
  } catch (err) {
    console.error('[vibe] /v1/me failed:', err.message);
  }
  return base;
}

// Generic authenticated call to the Vibe V1 API on behalf of the current user.
export async function vibeFetch(bearer, pathWithQuery, options = {}) {
  const headers = {
    'X-Api-Key': VIBE_APP_KEY,
    ...(options.headers || {}),
  };
  if (bearer) headers['Authorization'] = `Bearer ${bearer}`;
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${VIBE_API}${pathWithQuery}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? (typeof options.body === 'string' ? options.body : JSON.stringify(options.body)) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, json };
}
