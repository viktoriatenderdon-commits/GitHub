const state = {
  config: null,
  me: null,
  templates: [],
  currentTemplate: null,
  activeEntity: 'deals',
  fields: {},
  selectedRecords: {},
  recordData: {},
  mappings: {},
  placement: null,
  placementOptions: {},
}

const el = {
  userCard: document.querySelector('#userCard'),
  uploadForm: document.querySelector('#uploadForm'),
  refreshTemplates: document.querySelector('#refreshTemplates'),
  templateList: document.querySelector('#templateList'),
  emptyState: document.querySelector('#emptyState'),
  editorShell: document.querySelector('#editorShell'),
  templateTitle: document.querySelector('#templateTitle'),
  editor: document.querySelector('#editor'),
  warningList: document.querySelector('#warningList'),
  saveTemplate: document.querySelector('#saveTemplate'),
  fieldTabs: document.querySelector('#fieldTabs'),
  fieldFilter: document.querySelector('#fieldFilter'),
  fieldList: document.querySelector('#fieldList'),
  reloadFields: document.querySelector('#reloadFields'),
  scanPlaceholders: document.querySelector('#scanPlaceholders'),
  mappingList: document.querySelector('#mappingList'),
  recordSelectors: document.querySelector('#recordSelectors'),
  loadPlacementContext: document.querySelector('#loadPlacementContext'),
  renderPreview: document.querySelector('#renderPreview'),
  preview: document.querySelector('#preview'),
  downloadHtml: document.querySelector('#downloadHtml'),
  printPreview: document.querySelector('#printPreview'),
  toast: document.querySelector('#toast'),
}

function toast(message, type = 'success') {
  el.toast.textContent = message
  el.toast.className = `toast ${type}`
  window.clearTimeout(toast.timer)
  toast.timer = window.setTimeout(() => el.toast.classList.add('hidden'), 4200)
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
    },
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok || payload.success === false) {
    const message = payload?.error?.message || `Ошибка запроса ${response.status}`
    throw new Error(message)
  }
  return payload.data
}

function parsePlacement() {
  const params = new URLSearchParams(window.location.search)
  state.placement = params.get('placement')
  try {
    state.placementOptions = JSON.parse(params.get('placement_options') || '{}')
  } catch {
    state.placementOptions = {}
  }
}

function entityLabel(entity) {
  return state.config?.entities?.[entity]?.singularLabel || entity
}

function placeholder(entity, code) {
  return `{{${entity}.${code}}}`
}

function insertAtCursor(text) {
  el.editor.focus()
  const selection = window.getSelection()
  if (!selection || !selection.rangeCount) {
    el.editor.insertAdjacentText('beforeend', text)
    return
  }
  const range = selection.getRangeAt(0)
  range.deleteContents()
  range.insertNode(document.createTextNode(text))
  range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)
}

function extractPlaceholdersFromEditor() {
  const matches = new Set()
  const regex = /\{\{\s*([a-zA-Z_][\w-]*(?:\.[\w.-]+)+)\s*\}\}/g
  let match
  while ((match = regex.exec(el.editor.innerHTML))) {
    matches.add(match[1].trim())
  }
  return [...matches].sort()
}

function renderUser() {
  const gatewayUser = state.me?.gatewayUser || {}
  const currentUser = state.me?.currentUser || {}
  const name = gatewayUser.displayName || currentUser.name || 'Пользователь Bitrix24'
  const portal = state.me?.portal || 'портал не определен'
  const userId = gatewayUser.bitrixUserId || currentUser.bitrixUserId
  el.userCard.innerHTML = `
    <strong>${escapeHtml(name)}</strong><br>
    <span>${escapeHtml(portal)}${userId ? ` · ID ${escapeHtml(userId)}` : ''}</span>
  `
}

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function renderTemplates() {
  if (!state.templates.length) {
    el.templateList.innerHTML = '<p class="hint">Пока нет загруженных шаблонов.</p>'
    return
  }

  el.templateList.innerHTML = state.templates
    .map(
      (template) => `
        <article class="template-card ${state.currentTemplate?.id === template.id ? 'active' : ''}" data-template-id="${template.id}">
          <h3>${escapeHtml(template.title)}</h3>
          <p>${escapeHtml(template.originalName)} · ${escapeHtml(template.extension.toUpperCase())}</p>
          <p>${template.placeholders.length} полей · обновлен ${new Date(template.updatedAt).toLocaleString('ru-RU')}</p>
        </article>
      `,
    )
    .join('')
}

function openTemplate(template) {
  state.currentTemplate = template
  state.mappings = { ...(template.mappings || {}) }
  el.emptyState.classList.add('hidden')
  el.editorShell.classList.remove('hidden')
  el.templateTitle.value = template.title
  el.editor.innerHTML = template.contentHtml
  el.warningList.innerHTML = (template.warnings || [])
    .map((warning) => `<div class="warning">${escapeHtml(warning)}</div>`)
    .join('')
  renderTemplates()
  renderMappingList()
  renderPreview()
}

async function loadTemplates() {
  state.templates = await api('/api/templates')
  if (state.currentTemplate) {
    state.currentTemplate = state.templates.find((template) => template.id === state.currentTemplate.id) || null
  }
  renderTemplates()
}

function renderEntityTabs() {
  const entities = Object.keys(state.config.entities)
  el.fieldTabs.innerHTML = entities
    .map(
      (entity) => `
        <button class="tab ${state.activeEntity === entity ? 'active' : ''}" data-entity="${entity}" type="button">
          ${escapeHtml(state.config.entities[entity].label)}
        </button>
      `,
    )
    .join('')
}

async function loadFields(entity = state.activeEntity) {
  if (state.fields[entity]) return state.fields[entity]
  state.fields[entity] = await api(`/api/entities/${entity}/fields`)
  return state.fields[entity]
}

async function renderFields() {
  const fields = await loadFields(state.activeEntity)
  const filter = el.fieldFilter.value.trim().toLowerCase()
  const filtered = fields.filter((field) => {
    const haystack = `${field.code} ${field.title} ${field.type}`.toLowerCase()
    return haystack.includes(filter)
  })
  el.fieldList.innerHTML = filtered
    .slice(0, 160)
    .map(
      (field) => `
        <article class="field-card">
          <h3>${escapeHtml(field.title || field.code)}</h3>
          <p><code>${escapeHtml(placeholder(state.activeEntity, field.code))}</code></p>
          <p>${escapeHtml(field.code)} · ${escapeHtml(field.type)}</p>
          <button class="secondary small" type="button" data-insert="${escapeHtml(placeholder(state.activeEntity, field.code))}">
            Вставить в шаблон
          </button>
        </article>
      `,
    )
    .join('')
}

async function renderRecordSelectors() {
  const entities = Object.keys(state.config.entities)
  el.recordSelectors.innerHTML = entities
    .map(
      (entity) => `
        <div class="record-card">
          <label>
            ${escapeHtml(entityLabel(entity))}
            <select data-record-entity="${entity}">
              <option value="">Не выбрано</option>
            </select>
          </label>
        </div>
      `,
    )
    .join('')

  await Promise.all(
    entities.map(async (entity) => {
      const select = el.recordSelectors.querySelector(`[data-record-entity="${entity}"]`)
      try {
        const records = await api(`/api/entities/${entity}/records?limit=50`)
        select.innerHTML += records
          .map(
            (item) =>
              `<option value="${escapeHtml(item.id)}">${escapeHtml(item.label || `ID ${item.id}`)}</option>`,
          )
          .join('')
        if (state.selectedRecords[entity]) select.value = state.selectedRecords[entity]
      } catch (error) {
        select.innerHTML += `<option value="">Не удалось загрузить: ${escapeHtml(error.message)}</option>`
      }
    }),
  )
}

function renderMappingList() {
  if (!state.currentTemplate) return
  const placeholders = extractPlaceholdersFromEditor()
  if (!placeholders.length) {
    el.mappingList.innerHTML = '<p class="hint">В шаблоне нет плейсхолдеров. Вставьте поле из CRM или напишите вручную, например {{deals.title}}.</p>'
    return
  }

  el.mappingList.innerHTML = placeholders
    .map((item) => {
      const mapped = state.mappings[item] || item
      return `
        <div class="mapping-card">
          <code>{{${escapeHtml(item)}}}</code>
          <label>
            Источник значения
            <input data-mapping-key="${escapeHtml(item)}" value="${escapeHtml(mapped)}" placeholder="deals.title или manual.comment" />
          </label>
        </div>
      `
    })
    .join('')
}

async function saveTemplate() {
  if (!state.currentTemplate) return
  const body = {
    title: el.templateTitle.value.trim() || state.currentTemplate.title,
    contentHtml: el.editor.innerHTML,
    mappings: state.mappings,
    settings: state.currentTemplate.settings || {},
  }
  const saved = await api(`/api/templates/${state.currentTemplate.id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  })
  state.currentTemplate = saved
  await loadTemplates()
  openTemplate(saved)
  toast('Шаблон сохранен')
}

async function renderPreview() {
  if (!state.currentTemplate) return
  const rendered = await api(`/api/templates/${state.currentTemplate.id}/render`, {
    method: 'POST',
    body: JSON.stringify({
      contentHtml: el.editor.innerHTML,
      mappings: state.mappings,
      records: state.selectedRecords,
      recordData: state.recordData,
    }),
  })
  el.preview.innerHTML = rendered.html
}

async function loadPlacementContext() {
  const entityId = state.placementOptions?.ID || state.placementOptions?.id
  if (!state.placement || !entityId) {
    toast('Контекст карточки не найден. Откройте приложение из вкладки CRM или выберите запись вручную.', 'error')
    return
  }
  const context = await api(
    `/api/context?placement=${encodeURIComponent(state.placement)}&entityId=${encodeURIComponent(entityId)}`,
  )
  state.recordData = { ...state.recordData, ...(context.records || {}) }
  for (const [entity, record] of Object.entries(context.records || {})) {
    if (record?.id || record?.ID) state.selectedRecords[entity] = record.id || record.ID
  }
  await renderRecordSelectors()
  await renderPreview()
  toast('Контекст текущей карточки загружен')
}

function downloadPreviewHtml() {
  const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><title>${escapeHtml(
    state.currentTemplate?.title || 'Документ',
  )}</title><body>${el.preview.innerHTML}</body></html>`
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${state.currentTemplate?.title || 'document'}.html`
  link.click()
  URL.revokeObjectURL(url)
}

function bindEvents() {
  el.uploadForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    const button = el.uploadForm.querySelector('button')
    button.disabled = true
    try {
      const data = new FormData(el.uploadForm)
      const template = await api('/api/templates', { method: 'POST', body: data })
      await loadTemplates()
      openTemplate(template)
      el.uploadForm.reset()
      toast('Шаблон загружен')
    } catch (error) {
      toast(error.message, 'error')
    } finally {
      button.disabled = false
    }
  })

  el.refreshTemplates.addEventListener('click', () => loadTemplates().catch((error) => toast(error.message, 'error')))

  el.templateList.addEventListener('click', (event) => {
    const card = event.target.closest('[data-template-id]')
    if (!card) return
    const template = state.templates.find((item) => item.id === card.dataset.templateId)
    if (template) openTemplate(template)
  })

  document.querySelectorAll('[data-command]').forEach((button) => {
    button.addEventListener('click', () => document.execCommand(button.dataset.command, false))
  })

  el.saveTemplate.addEventListener('click', () => saveTemplate().catch((error) => toast(error.message, 'error')))
  el.editor.addEventListener('input', () => renderMappingList())
  el.scanPlaceholders.addEventListener('click', renderMappingList)
  el.renderPreview.addEventListener('click', () => renderPreview().catch((error) => toast(error.message, 'error')))
  el.downloadHtml.addEventListener('click', downloadPreviewHtml)
  el.printPreview.addEventListener('click', () => window.print())
  el.loadPlacementContext.addEventListener('click', () => loadPlacementContext().catch((error) => toast(error.message, 'error')))

  el.fieldTabs.addEventListener('click', async (event) => {
    const tab = event.target.closest('[data-entity]')
    if (!tab) return
    state.activeEntity = tab.dataset.entity
    renderEntityTabs()
    await renderFields().catch((error) => toast(error.message, 'error'))
  })

  el.fieldFilter.addEventListener('input', () => renderFields().catch((error) => toast(error.message, 'error')))
  el.reloadFields.addEventListener('click', async () => {
    state.fields = {}
    await renderFields()
    toast('Поля CRM обновлены')
  })

  el.fieldList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-insert]')
    if (!button) return
    insertAtCursor(button.dataset.insert)
    renderMappingList()
  })

  el.mappingList.addEventListener('input', (event) => {
    const input = event.target.closest('[data-mapping-key]')
    if (!input) return
    state.mappings[input.dataset.mappingKey] = input.value.trim()
  })

  el.recordSelectors.addEventListener('change', async (event) => {
    const select = event.target.closest('[data-record-entity]')
    if (!select) return
    state.selectedRecords[select.dataset.recordEntity] = select.value
    await renderPreview().catch((error) => toast(error.message, 'error'))
  })
}

async function init() {
  parsePlacement()
  bindEvents()
  state.config = await api('/api/config')
  renderEntityTabs()

  try {
    state.me = await api('/api/me')
    renderUser()
  } catch (error) {
    el.userCard.textContent = `Авторизация не подтверждена: ${error.message}`
  }

  await Promise.all([loadTemplates(), renderFields(), renderRecordSelectors()])
  if (state.templates[0]) openTemplate(state.templates[0])
  if (state.placement && state.placementOptions?.ID) {
    await loadPlacementContext().catch(() => undefined)
  }
}

init().catch((error) => {
  toast(error.message, 'error')
})
