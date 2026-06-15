const express = require('express');
const router = express.Router();
const { optionalAuth, VIBE_API_KEY, VIBE_API_BASE } = require('../middleware/auth');
const axios = require('axios');

// GET /api/auth/me - get current user info
router.get('/me', optionalAuth, (req, res) => {
  res.json({
    user: req.user,
    authenticated: !!(req.user?.bitrixUserId && req.user.bitrixUserId !== 'anonymous' && req.user.bitrixUserId !== 'dev')
  });
});

// GET /api/auth/status - check auth status without loading user
router.get('/status', (req, res) => {
  const vibeAuth = req.headers['x-vibe-authorization'] || req.headers['authorization'] || '';
  const sessionToken = vibeAuth.replace(/^Bearer\s+/i, '').trim();
  const hasSession = sessionToken.startsWith('vibe_session_');

  res.json({
    hasSession,
    mode: process.env.NODE_ENV || 'development'
  });
});

module.exports = router;
