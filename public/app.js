const state = {
  user: null,
  placement: null,
  templates: [],
  selectedId: null,
  crmFields: { deal: [], contact: [], company: [] },
  preview: [],
  entityContext: { entityType: null, entityId: null },
};

const ENTITY_LABELS = { deal: 'Сделка', contact: 'Контакт', company: 'Компания' };
const FILE_BADGES = { docx: 'DOCX', doc: 'DOC', xlsx: 'XLSX', xls: 'XLS', pdf: 'PDF' };

function getPlacementFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const placement = params.get('placement') || '';
  let entityType = null;
  let entityId = null;

  const optsRaw = params.get('placement_options');
  if (optsRaw) {
    try {
      const opts = JSON.parse(optsRaw);
      entityId = opts.ID || opts.id || null;
    } catch { /* ignore */ }
  }

  if (placement.includes('DEAL')) entityType = 'deal';
  else if (placement.includes('CONTACT')) entityType = 'contact';
  else if (placement.includes('COMPANY')) entityType = 'company';

  return { placement, entityType, entityId };
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers,
    },
  });

  if (path.includes('/generate') && res.ok) return res;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || `Ошибка ${res.status}`);
  return data;
}

function showToast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function showError(msg) {
  const el = document.getElementById('error');
  el.textContent = msg;
  el.style.display = 'block';
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${name}`));
}

function renderTemplates() {
  const list = document.getElementById('templateList');
  if (!state.templates.length) {
    list.innerHTML = '<div class="empty-state">Нет загруженных шаблонов</div>';
    return;
  }

  list.innerHTML = state.templates.map((t) => `
    <div class="template-item ${t.id === state.selectedId ? 'selected' : ''}" data-id="${t.id}">
      <div>
        <strong>${escapeHtml(t.name)}</strong>
        <div class="meta">
          <span class="badge">${FILE_BADGES[t.file_type] || t.file_type}</span>
          ${t.placeholders?.length || 0} полей · ${formatDate(t.updated_at)}
        </div>
      </div>
      <div class="actions">
        <button class="btn btn-secondary btn-sm select-btn" data-id="${t.id}">Выбрать</button>
        <button class="btn btn-danger btn-sm delete-btn" data-id="${t.id}">✕</button>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('.select-btn, .template-item').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.classList.contains('delete-btn')) return;
      const id = el.dataset.id || el.closest('.template-item')?.dataset.id;
      if (id) selectTemplate(id);
    });
  });

  list.querySelectorAll('.delete-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Удалить шаблон?')) return;
      await api(`/api/templates/${btn.dataset.id}`, { method: 'DELETE' });
      if (state.selectedId === btn.dataset.id) state.selectedId = null;
      await loadTemplates();
      renderMapping();
      renderGenerate();
      showToast('Шаблон удалён');
    });
  });
}

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('ru-RU');
}

async function selectTemplate(id) {
  state.selectedId = id;
  renderTemplates();
  await loadMappings();
  renderMapping();
  renderGenerate();
}

async function loadTemplates() {
  const res = await api('/api/templates');
  state.templates = res.data || [];
}

async function loadCrmFields() {
  try {
    const res = await api('/api/crm/fields');
    state.crmFields = res.data || state.crmFields;
  } catch (err) {
    console.warn('CRM fields:', err.message);
  }
}

async function loadMappings() {
  if (!state.selectedId) return;
  const tpl = state.templates.find((t) => t.id === state.selectedId);
  if (!tpl) return;

  try {
    const q = new URLSearchParams();
    if (state.entityContext.entityType) q.set('entityType', state.entityContext.entityType);
    if (state.entityContext.entityId) q.set('entityId', state.entityContext.entityId);
    const res = await api(`/api/templates/${state.selectedId}/preview-data?${q}`);
    state.preview = res.data?.preview || [];
  } catch {
    state.preview = [];
  }
}

function renderMapping() {
  const el = document.getElementById('mappingContent');
  const tpl = state.templates.find((t) => t.id === state.selectedId);

  if (!tpl) {
    el.innerHTML = '<div class="empty-state">Выберите шаблон на вкладке «Шаблоны»</div>';
    return;
  }

  const placeholders = tpl.placeholders?.length
    ? tpl.placeholders
    : (tpl.mappings || []).map((m) => m.placeholder);

  if (!placeholders.length) {
    el.innerHTML = `
      <p>Шаблон <strong>${escapeHtml(tpl.name)}</strong> не содержит плейсхолдеров <code>{{поле}}</code>.</p>
      <p class="help-text">Добавьте в документ метки вида {{deal.title}} и перезагрузите шаблон.</p>
    `;
    return;
  }

  const existing = Object.fromEntries((tpl.mappings || []).map((m) => [m.placeholder, m]));

  el.innerHTML = `
    <p style="margin-bottom:12px">Шаблон: <strong>${escapeHtml(tpl.name)}</strong></p>
    <div style="margin-bottom:16px">${placeholders.map((p) => `<span class="placeholder-tag">{{${escapeHtml(p)}}}</span>`).join('')}</div>
    <table class="mapping-table">
      <thead>
        <tr>
          <th>Плейсхолдер</th>
          <th>Сущность CRM</th>
          <th>Поле</th>
          <th>Авто</th>
          <th>Значение по умолчанию</th>
        </tr>
      </thead>
      <tbody id="mappingRows">
        ${placeholders.map((ph) => renderMappingRow(ph, existing[ph])).join('')}
      </tbody>
    </table>
    <div class="toolbar" style="margin-top:16px">
      <button class="btn btn-primary" id="saveMappings">Сохранить настройки</button>
      <button class="btn btn-secondary" id="autoMap">Авто-привязка полей</button>
    </div>
  `;

  document.getElementById('saveMappings').addEventListener('click', saveMappings);
  document.getElementById('autoMap').addEventListener('click', autoMapFields);
}

function renderMappingRow(placeholder, existing = {}) {
  const entity = existing.entity_type || guessEntity(placeholder);
  const fields = state.crmFields[entity] || [];

  return `
    <tr data-placeholder="${escapeHtml(placeholder)}">
      <td><code>{{${escapeHtml(placeholder)}}}</code></td>
      <td>
        <select class="entity-select">
          <option value="deal" ${entity === 'deal' ? 'selected' : ''}>Сделка</option>
          <option value="contact" ${entity === 'contact' ? 'selected' : ''}>Контакт</option>
          <option value="company" ${entity === 'company' ? 'selected' : ''}>Компания</option>
        </select>
      </td>
      <td>
        <select class="field-select">
          ${fields.map((f) => `
            <option value="${f.code}" ${existing.field_code === f.code ? 'selected' : ''}>${escapeHtml(f.label)}</option>
          `).join('')}
        </select>
      </td>
      <td>
        <label class="checkbox-label">
          <input type="checkbox" class="auto-fill" ${existing.auto_fill !== 0 ? 'checked' : ''} />
          Авто
        </label>
      </td>
      <td><input type="text" class="default-value" value="${escapeHtml(existing.default_value || '')}" placeholder="Если пусто в CRM" /></td>
    </tr>
  `;
}

function guessEntity(placeholder) {
  const p = placeholder.toLowerCase();
  if (p.startsWith('deal.') || p.startsWith('deal_')) return 'deal';
  if (p.startsWith('contact.') || p.startsWith('contact_')) return 'contact';
  if (p.startsWith('company.') || p.startsWith('company_')) return 'company';
  return 'deal';
}

function guessFieldCode(placeholder) {
  const parts = placeholder.split(/[._]/);
  return parts.length > 1 ? parts.slice(1).join('_') : placeholder;
}

function autoMapFields() {
  document.querySelectorAll('#mappingRows tr').forEach((row) => {
    const ph = row.dataset.placeholder;
    const entity = guessEntity(ph);
    const fieldCode = guessFieldCode(ph);

    row.querySelector('.entity-select').value = entity;
    const fieldSelect = row.querySelector('.field-select');
    const fields = state.crmFields[entity] || [];

    fieldSelect.innerHTML = fields.map((f) =>
      `<option value="${f.code}" ${f.code.toLowerCase() === fieldCode.toLowerCase() ? 'selected' : ''}>${escapeHtml(f.label)}</option>`
    ).join('');

    const match = fields.find((f) => f.code.toLowerCase() === fieldCode.toLowerCase());
    if (match) fieldSelect.value = match.code;
  });
  showToast('Авто-привязка выполнена');
}

async function saveMappings() {
  const mappings = [];
  document.querySelectorAll('#mappingRows tr').forEach((row) => {
    const placeholder = row.dataset.placeholder;
    const entity_type = row.querySelector('.entity-select').value;
    const field_code = row.querySelector('.field-select').value;
    const field_label = row.querySelector('.field-select').selectedOptions[0]?.text || '';
    const auto_fill = row.querySelector('.auto-fill').checked;
    const default_value = row.querySelector('.default-value').value;
    mappings.push({ placeholder, entity_type, field_code, field_label, auto_fill, default_value });
  });

  await api(`/api/templates/${state.selectedId}/mappings`, {
    method: 'PUT',
    body: JSON.stringify({ mappings }),
  });

  await loadTemplates();
  await loadMappings();
  renderGenerate();
  showToast('Настройки полей сохранены');
}

function renderGenerate() {
  const el = document.getElementById('generateContent');
  const tpl = state.templates.find((t) => t.id === state.selectedId);

  if (!tpl) {
    el.innerHTML = '<div class="empty-state">Выберите шаблон для генерации</div>';
    return;
  }

  const ctx = state.entityContext;
  const hasContext = ctx.entityType && ctx.entityId;

  el.innerHTML = `
    <p style="margin-bottom:16px">Шаблон: <strong>${escapeHtml(tpl.name)}</strong></p>

    <div class="grid-2">
      <div>
        <div class="form-group">
          <label>Тип сущности CRM</label>
          <select id="genEntityType">
            <option value="">— не выбрано —</option>
            <option value="deal" ${ctx.entityType === 'deal' ? 'selected' : ''}>Сделка</option>
            <option value="contact" ${ctx.entityType === 'contact' ? 'selected' : ''}>Контакт</option>
            <option value="company" ${ctx.entityType === 'company' ? 'selected' : ''}>Компания</option>
          </select>
        </div>
        <div class="form-group">
          <label>ID сущности в CRM</label>
          <input type="text" id="genEntityId" value="${ctx.entityId || ''}" placeholder="Например: 42" />
        </div>
        <div class="toolbar">
          <button class="btn btn-secondary" id="loadPreview">Обновить предпросмотр</button>
          <button class="btn btn-success" id="generateDoc">Скачать документ</button>
        </div>
        ${hasContext ? '<p class="help-text">Данные подставятся автоматически из открытой карточки CRM</p>' : ''}
      </div>

      <div>
        <h3 style="font-size:0.95rem;margin-bottom:10px">Предпросмотр значений</h3>
        <div id="previewData" class="preview-grid">
          ${renderPreviewRows()}
        </div>
      </div>
    </div>

    <div id="manualFields" class="manual-fields"></div>
  `;

  document.getElementById('loadPreview').addEventListener('click', async () => {
    state.entityContext = {
      entityType: document.getElementById('genEntityType').value,
      entityId: document.getElementById('genEntityId').value,
    };
    await loadMappings();
    document.getElementById('previewData').innerHTML = renderPreviewRows();
    renderManualFields();
  });

  document.getElementById('generateDoc').addEventListener('click', generateDocument);
  renderManualFields();
}

function renderPreviewRows() {
  if (!state.preview.length) {
    return '<div class="empty-state" style="padding:20px">Нажмите «Обновить предпросмотр»</div>';
  }
  return state.preview.map((p) => `
    <div class="preview-row">
      <div class="key">{{${escapeHtml(p.placeholder)}}}</div>
      <div>${escapeHtml(p.value || '—')}</div>
    </div>
  `).join('');
}

function renderManualFields() {
  const el = document.getElementById('manualFields');
  const manual = (state.preview || []).filter((p) => !p.auto_fill);
  if (!manual.length) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = `
    <h3 style="font-size:0.95rem;margin-bottom:8px">Ручной ввод полей</h3>
    ${manual.map((p) => `
      <div class="form-group">
        <label>{{${escapeHtml(p.placeholder)}}}</label>
        <input type="text" class="manual-input" data-ph="${escapeHtml(p.placeholder)}" value="${escapeHtml(p.value || '')}" />
      </div>
    `).join('')}
  `;
}

async function generateDocument() {
  const entityType = document.getElementById('genEntityType').value;
  const entityId = document.getElementById('genEntityId').value;
  const manualValues = {};

  document.querySelectorAll('.manual-input').forEach((input) => {
    manualValues[input.dataset.ph] = input.value;
  });

  try {
    const res = await fetch(`/api/templates/${state.selectedId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entityType, entityId, manualValues }),
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Ошибка генерации');
    }

    const blob = await res.blob();
    const disposition = res.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename\*=UTF-8''(.+)/);
    const filename = match ? decodeURIComponent(match[1]) : 'document.docx';

    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Документ сгенерирован');
  } catch (err) {
    showToast(err.message);
  }
}

async function init() {
  const placement = getPlacementFromUrl();
  state.entityContext = { entityType: placement.entityType, entityId: placement.entityId };

  try {
    const params = new URLSearchParams(window.location.search);
    const meRes = await api(`/api/auth/me?${params}`);
    state.user = meRes.data;
    state.placement = meRes.data?.placement || placement;

    document.getElementById('loading').style.display = 'none';
    document.getElementById('main').style.display = 'block';

    const name = state.user.userName || `Пользователь #${state.user.userId}`;
    document.getElementById('userBadge').textContent = `${name} · ${state.user.portal || 'Битрикс24'}`;

    if (state.entityContext.entityType && state.entityContext.entityId) {
      const banner = document.getElementById('contextBanner');
      banner.classList.remove('hidden');
      document.getElementById('contextText').textContent =
        `Контекст CRM: ${ENTITY_LABELS[state.entityContext.entityType] || state.entityContext.entityType} #${state.entityContext.entityId}`;
    }

    await Promise.all([loadTemplates(), loadCrmFields()]);
    renderTemplates();

    if (state.templates.length) {
      await selectTemplate(state.templates[0].id);
    }
  } catch (err) {
    document.getElementById('loading').style.display = 'none';
    showError(err.message || 'Ошибка авторизации. Откройте приложение из Битрикс24.');
  }
}

document.getElementById('uploadForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = new FormData();
  form.append('name', document.getElementById('templateName').value);
  form.append('description', document.getElementById('templateDesc').value);
  form.append('file', document.getElementById('templateFile').files[0]);

  try {
    const res = await api('/api/templates', { method: 'POST', body: form });
    showToast(`Шаблон загружен (${res.data.placeholders?.length || 0} полей)`);
    document.getElementById('uploadForm').reset();
    await loadTemplates();
    renderTemplates();
    if (res.data.id) await selectTemplate(res.data.id);
  } catch (err) {
    showToast(err.message);
  }
});

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => switchTab(tab.dataset.tab));
});

document.addEventListener('change', (e) => {
  if (e.target.classList.contains('entity-select')) {
    const row = e.target.closest('tr');
    const entity = e.target.value;
    const fieldSelect = row.querySelector('.field-select');
    const fields = state.crmFields[entity] || [];
    fieldSelect.innerHTML = fields.map((f) =>
      `<option value="${f.code}">${escapeHtml(f.label)}</option>`
    ).join('');
  }
});

init();
