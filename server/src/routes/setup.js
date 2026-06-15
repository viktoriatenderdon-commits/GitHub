const express = require('express');
const router = express.Router();
const axios = require('axios');
const { VIBE_API_KEY, VIBE_API_BASE } = require('../middleware/auth');

const APP_URL_KEY = 'APP_URL';
let configuredAppUrl = process.env.APP_URL || '';

const PLACEMENTS_TO_BIND = [
  { placement: 'LEFT_MENU', title: 'Конструктор документов' },
  { placement: 'CRM_DEAL_DETAIL_TAB', title: 'Документы сделки' },
  { placement: 'CRM_CONTACT_DETAIL_TAB', title: 'Документы контакта' },
  { placement: 'CRM_COMPANY_DETAIL_TAB', title: 'Документы компании' },
];

function getAppUrl(req) {
  if (configuredAppUrl) return configuredAppUrl;
  const protocol = req.headers['x-forwarded-proto'] || req.protocol;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${protocol}://${host}`;
}

// GET /api/setup/status
router.get('/status', async (req, res) => {
  try {
    const listResp = await axios.get(`${VIBE_API_BASE}/v1/placements`, {
      headers: { 'X-Api-Key': VIBE_API_KEY },
      timeout: 5000
    });
    const placements = listResp.data?.data || [];
    const bound = placements.map(p => p.placement || p.code);
    const requiredCodes = PLACEMENTS_TO_BIND.map(p => p.placement);
    const allBound = requiredCodes.every(c => bound.includes(c));

    res.json({
      success: true,
      data: {
        placementsBound: placements.length,
        allPlacementsBound: allBound,
        placements,
        appUrl: getAppUrl(req),
        vibeApiKey: VIBE_API_KEY ? '✓ настроен' : '✗ не настроен'
      }
    });
  } catch (e) {
    res.json({ success: true, data: { error: e.message, appUrl: getAppUrl(req) } });
  }
});

// POST /api/setup/bind-placements - bind placements using gateway-injected session
router.post('/bind-placements', async (req, res) => {
  const vibeAuth = req.headers['x-vibe-authorization'] || req.headers['authorization'] || '';
  const sessionToken = vibeAuth.replace(/^Bearer\s+/i, '').trim();

  if (!sessionToken || !sessionToken.startsWith('vibe_session_')) {
    return res.status(401).json({
      error: 'Для привязки плейсментов необходима авторизация через Битрикс24',
      hint: 'Откройте приложение через Битрикс24 или завершите OAuth-авторизацию'
    });
  }

  const appUrl = req.body.appUrl || getAppUrl(req);
  const results = [];

  for (const p of PLACEMENTS_TO_BIND) {
    try {
      const resp = await axios.post(`${VIBE_API_BASE}/v1/placements/bind`, {
        placement: p.placement,
        handler: `${VIBE_API_BASE}/v1/bitrix-handler`,
        title: p.title,
        appUrl: appUrl
      }, {
        headers: {
          'X-Api-Key': VIBE_API_KEY,
          'Authorization': `Bearer ${sessionToken}`,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      });

      results.push({ placement: p.placement, success: resp.data?.success, data: resp.data?.data });
    } catch (e) {
      const errData = e.response?.data || {};
      results.push({ placement: p.placement, success: false, error: errData.error?.message || e.message });
    }
  }

  const successCount = results.filter(r => r.success).length;
  res.json({
    success: true,
    data: { results, successCount, total: PLACEMENTS_TO_BIND.length }
  });
});

// GET /api/setup/oauth-url - get OAuth authorize URL for manual setup
router.get('/oauth-url', (req, res) => {
  const appUrl = getAppUrl(req);
  const callbackUrl = `${appUrl}/api/setup/oauth-callback`;
  const state = Math.random().toString(36).substring(2) + Date.now().toString(36);
  const authorizeUrl = `${VIBE_API_BASE}/v1/oauth/authorize?app_key=${VIBE_API_KEY}&redirect_uri=${encodeURIComponent(callbackUrl)}&state=${state}`;
  res.json({ success: true, data: { authorizeUrl, callbackUrl, state } });
});

// GET /api/setup/oauth-callback - OAuth callback endpoint
router.get('/oauth-callback', async (req, res) => {
  const { code, state } = req.query;
  if (!code) {
    return res.redirect('/?setup_error=no_code');
  }

  try {
    const appUrl = getAppUrl(req);
    const callbackUrl = `${appUrl}/api/setup/oauth-callback`;

    const tokenResp = await axios.post(`${VIBE_API_BASE}/v1/oauth/token`, {
      app_key: VIBE_API_KEY,
      code,
      redirect_uri: callbackUrl
    }, { timeout: 10000 });

    if (!tokenResp.data?.success) {
      throw new Error(tokenResp.data?.error?.message || 'Token exchange failed');
    }

    const sessionToken = tokenResp.data.access_token || tokenResp.data.data?.access_token;

    if (sessionToken) {
      // Auto-bind placements
      for (const p of PLACEMENTS_TO_BIND) {
        try {
          await axios.post(`${VIBE_API_BASE}/v1/placements/bind`, {
            placement: p.placement,
            handler: `${VIBE_API_BASE}/v1/bitrix-handler`,
            title: p.title,
            appUrl: appUrl
          }, {
            headers: {
              'X-Api-Key': VIBE_API_KEY,
              'Authorization': `Bearer ${sessionToken}`
            },
            timeout: 10000
          });
        } catch (e) {
          console.error(`Failed to bind ${p.placement}:`, e.message);
        }
      }
    }

    res.redirect('/?setup_complete=1');
  } catch (e) {
    console.error('OAuth callback error:', e.message);
    res.redirect(`/?setup_error=${encodeURIComponent(e.message)}`);
  }
});

module.exports = router;
