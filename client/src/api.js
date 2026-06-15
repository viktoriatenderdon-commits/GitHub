// Same-origin API. Gateway injects auth; we just send credentials.
async function req(method, url, body, isForm) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (body && !isForm) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  } else if (isForm) {
    opts.body = body;
  }
  const res = await fetch(url, opts);
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || json.error || 'Ошибка запроса');
    return json;
  }
  if (!res.ok) throw new Error('Ошибка запроса');
  return res;
}

export const api = {
  me: () => req('GET', '/api/me'),
  fields: () => req('GET', '/api/fields'),
  searchEntities: (entity, q) => req('GET', `/api/entities/${entity}/search?q=${encodeURIComponent(q || '')}`),
  listTemplates: () => req('GET', '/api/templates'),
  getTemplate: (id) => req('GET', `/api/templates/${id}`),
  createTemplate: (data) => req('POST', '/api/templates', data),
  updateTemplate: (id, data) => req('PUT', `/api/templates/${id}`, data),
  deleteTemplate: (id) => req('DELETE', `/api/templates/${id}`),
  uploadTemplate: (formData) => req('POST', '/api/templates/upload', formData, true),
  generate: async (id, payload) => {
    const res = await fetch(`/api/templates/${id}/generate`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let msg = 'Ошибка генерации';
      try {
        const j = await res.json();
        msg = j.message || j.error || msg;
      } catch {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    const disp = res.headers.get('content-disposition') || '';
    let filename = 'document';
    const m = disp.match(/filename\*=UTF-8''([^;]+)/);
    if (m) filename = decodeURIComponent(m[1]);
    return { blob, filename };
  },
  originalUrl: (id) => `/api/templates/${id}/original`,
};

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
