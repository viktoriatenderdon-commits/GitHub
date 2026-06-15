const axios = require("axios");
const config = require("./config");

const ENTITY_PATHS = {
  deal: "deals",
  deals: "deals",
  company: "companies",
  companies: "companies",
  contact: "contacts",
  contacts: "contacts",
  client: "contacts",
  clients: "contacts",
};

function normalizeSessionToken(rawToken) {
  if (!rawToken) return "";
  return rawToken.replace(/^Bearer\s+/i, "").trim();
}

function buildHeaders(sessionToken) {
  const token = normalizeSessionToken(sessionToken);
  const headers = {
    "X-Api-Key": config.vibecodeAppKey,
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

async function request(method, path, { sessionToken, data, params } = {}) {
  if (!config.vibecodeAppKey) {
    throw new Error("VIBECODE_APP_KEY is required");
  }

  const response = await axios({
    method,
    url: `${config.vibecodeApiUrl}${path}`,
    headers: buildHeaders(sessionToken),
    data,
    params,
    timeout: 20000,
  });

  if (!response.data?.success) {
    const message = response.data?.error?.message || "VibeCode API request failed";
    throw new Error(message);
  }

  return response.data.data;
}

function resolveEntityPath(entityType) {
  const normalized = String(entityType || "").toLowerCase();
  const path = ENTITY_PATHS[normalized];
  if (!path) {
    throw new Error(`Unsupported entity type: ${entityType}`);
  }
  return path;
}

async function getCurrentContext(sessionToken) {
  return request("GET", "/me", { sessionToken });
}

async function exchangeOauthCode({ code, redirectUri }) {
  return request("POST", "/oauth/token", {
    data: {
      app_key: config.vibecodeAppKey,
      code,
      redirect_uri: redirectUri,
    },
  });
}

async function fetchEntityById({ entityType, entityId, sessionToken }) {
  const path = resolveEntityPath(entityType);
  return request("GET", `/${path}/${entityId}`, { sessionToken });
}

async function fetchEntityList({ entityType, sessionToken, limit = 20, select }) {
  const path = resolveEntityPath(entityType);
  return request("GET", `/${path}`, {
    sessionToken,
    params: {
      limit,
      select: select?.join(","),
    },
  });
}

module.exports = {
  getCurrentContext,
  exchangeOauthCode,
  fetchEntityById,
  fetchEntityList,
  normalizeSessionToken,
};
