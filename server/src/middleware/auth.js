const axios = require('axios');
const NodeCache = require('node-cache');

const VIBE_API_KEY = process.env.VIBE_API_KEY || 'vibe_app_local_6a2fa6d7ac64d5_33983338_hZzNJ5m332AHZjpIfv0wucHoscfA3u6Sh8S0K5IjmCI6oWSWGv_d63016';
const VIBE_API_BASE = 'https://vibecode.bitrix24.tech';

// Cache user sessions for 20 minutes
const sessionCache = new NodeCache({ stdTTL: 1200 });

async function resolveUser(sessionToken) {
  const cached = sessionCache.get(sessionToken);
  if (cached) return cached;

  try {
    const resp = await axios.get(`${VIBE_API_BASE}/v1/me`, {
      headers: {
        'X-Api-Key': VIBE_API_KEY,
        'Authorization': `Bearer ${sessionToken}`
      },
      timeout: 5000
    });

    if (resp.data?.success) {
      const user = {
        bitrixUserId: resp.data.data?.currentUser?.bitrixUserId || null,
        portal: resp.data.data?.portal || null,
        sessionToken
      };
      sessionCache.set(sessionToken, user);
      return user;
    }
  } catch (err) {
    // ignore
  }
  return null;
}

async function authMiddleware(req, res, next) {
  // Gateway injects X-Vibe-Authorization on all requests
  const vibeAuth = req.headers['x-vibe-authorization'] || req.headers['authorization'] || '';
  const sessionToken = vibeAuth.replace(/^Bearer\s+/i, '').trim();

  if (sessionToken && sessionToken.startsWith('vibe_session_')) {
    const user = await resolveUser(sessionToken);
    if (user) {
      req.user = user;
      req.sessionToken = sessionToken;
      return next();
    }
  }

  // Dev mode: allow without auth (useful for testing)
  if (process.env.NODE_ENV !== 'production' || process.env.ALLOW_NO_AUTH === 'true') {
    req.user = { bitrixUserId: 'dev', portal: null, sessionToken: null };
    req.sessionToken = null;
    return next();
  }

  return res.status(401).json({ error: 'Необходима авторизация через Битрикс24' });
}

// Optional auth: attach user if available, don't fail if not
async function optionalAuth(req, res, next) {
  const vibeAuth = req.headers['x-vibe-authorization'] || req.headers['authorization'] || '';
  const sessionToken = vibeAuth.replace(/^Bearer\s+/i, '').trim();

  if (sessionToken && sessionToken.startsWith('vibe_session_')) {
    const user = await resolveUser(sessionToken);
    req.user = user || { bitrixUserId: 'anonymous', portal: null, sessionToken: null };
    req.sessionToken = sessionToken;
  } else {
    req.user = { bitrixUserId: 'anonymous', portal: null, sessionToken: null };
    req.sessionToken = null;
  }
  next();
}

module.exports = { authMiddleware, optionalAuth, VIBE_API_KEY, VIBE_API_BASE };
