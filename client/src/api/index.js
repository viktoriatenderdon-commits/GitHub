const BASE = '/api';

async function request(method, path, data, opts = {}) {
  const config = {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...opts
  };

  if (data && !(data instanceof FormData)) {
    config.body = JSON.stringify(data);
  } else if (data instanceof FormData) {
    delete config.headers['Content-Type'];
    config.body = data;
  }

  const resp = await fetch(`${BASE}${path}`, config);
  const ct = resp.headers.get('content-type') || '';

  if (ct.includes('application/json')) {
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.error || `HTTP ${resp.status}`);
    return json;
  }

  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, data) => request('POST', path, data),
  patch: (path, data) => request('PATCH', path, data),
  delete: (path) => request('DELETE', path),
  upload: (path, formData) => request('POST', path, formData),
  download: (path) => request('GET', path, null, { headers: {} })
};

// Templates API
export const templatesApi = {
  list: () => api.get('/templates'),
  get: (id) => api.get(`/templates/${id}`),
  upload: (formData) => api.upload('/templates/upload', formData),
  update: (id, data) => api.patch(`/templates/${id}`, data),
  delete: (id) => api.delete(`/templates/${id}`),
  download: (id) => api.download(`/templates/${id}/download`),
  preview: (id) => api.get(`/templates/${id}/preview`),
  rescan: (id) => api.post(`/templates/${id}/rescan`, {})
};

// Fields API
export const fieldsApi = {
  list: (templateId) => api.get(`/fields/${templateId}`),
  create: (templateId, data) => api.post(`/fields/${templateId}`, data),
  update: (templateId, fieldId, data) => api.patch(`/fields/${templateId}/${fieldId}`, data),
  delete: (templateId, fieldId) => api.delete(`/fields/${templateId}/${fieldId}`),
  bulkUpdate: (templateId, fields) => api.post(`/fields/${templateId}/bulk-update`, { fields })
};

// CRM API
export const crmApi = {
  getFields: (entityType) => api.get(`/crm/fields/${entityType}`),
  search: (entityType, q) => api.get(`/crm/search/${entityType}?q=${encodeURIComponent(q)}`),
  getEntity: (entityType, id) => api.get(`/crm/entity/${entityType}/${id}`)
};

// Documents API
export const documentsApi = {
  list: () => api.get('/documents'),
  generate: (data) => request('POST', '/documents/generate', data, { headers: {} }),
  preview: (data) => api.post('/documents/preview', data),
  download: (id) => api.download(`/documents/${id}/download`),
  delete: (id) => api.delete(`/documents/${id}`)
};

// Auth API
export const authApi = {
  me: () => api.get('/auth/me'),
  status: () => api.get('/auth/status')
};
