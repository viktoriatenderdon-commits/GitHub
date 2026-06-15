const ENTITY_ALIASES = {
  deal: 'deals',
  deals: 'deals',
  company: 'companies',
  companies: 'companies',
  client: 'contacts',
  clients: 'contacts',
  contact: 'contacts',
  contacts: 'contacts',
  manual: 'manual',
}

export const CRM_ENTITIES = {
  deals: {
    label: 'Сделки',
    singularLabel: 'Сделка',
    aliases: ['deal', 'deals'],
    titleFields: ['title', 'opportunity', 'stageId'],
  },
  companies: {
    label: 'Компании',
    singularLabel: 'Компания',
    aliases: ['company', 'companies'],
    titleFields: ['title', 'companyType', 'industry'],
  },
  contacts: {
    label: 'Клиенты',
    singularLabel: 'Клиент',
    aliases: ['client', 'clients', 'contact', 'contacts'],
    titleFields: ['name', 'lastName', 'phone', 'email'],
  },
}

export function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function textToHtml(text = '') {
  const normalized = String(text || '').replace(/\r\n/g, '\n').trim()
  if (!normalized) {
    return '<p>Начните редактировать шаблон или вставьте поле из CRM: {{deals.title}}</p>'
  }

  return normalized
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('\n')
}

export function stripHtml(html = '') {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

export function sanitizeEditableHtml(html = '') {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/?(iframe|object|embed|link|meta|base)[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(href|src)\s*=\s*("|')\s*javascript:[\s\S]*?\2/gi, ' $1="#"')
}

export function normalizePlaceholder(raw = '') {
  const trimmed = String(raw).trim().replace(/^\{\{/, '').replace(/\}\}$/, '').trim()
  const [scope, ...pathParts] = trimmed.split('.').map((part) => part.trim()).filter(Boolean)
  const entity = ENTITY_ALIASES[scope]
  const path = pathParts.join('.')

  if (!entity || !path) {
    return null
  }

  return {
    raw: trimmed,
    token: `{{${trimmed}}}`,
    entity,
    field: path,
    canonical: `${entity}.${path}`,
  }
}

export function extractPlaceholders(input = '') {
  const text = String(input)
  const found = new Map()
  const pattern = /\{\{\s*([a-zA-Z_][\w-]*(?:\.[\w.-]+)+)\s*\}\}/g
  let match

  while ((match = pattern.exec(text))) {
    const placeholder = normalizePlaceholder(match[0])
    if (placeholder) {
      found.set(placeholder.raw, placeholder)
    }
  }

  return [...found.values()].sort((a, b) => a.raw.localeCompare(b.raw))
}

export function getByPath(record, path) {
  if (!record || !path) return ''

  return String(path)
    .split('.')
    .reduce((value, key) => {
      if (value == null) return undefined
      if (Object.prototype.hasOwnProperty.call(value, key)) return value[key]

      const upper = key.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()
      if (Object.prototype.hasOwnProperty.call(value, upper)) return value[upper]

      return undefined
    }, record)
}

export function formatValue(value) {
  if (value == null) return ''
  if (Array.isArray(value)) {
    return value.map(formatValue).filter(Boolean).join(', ')
  }
  if (typeof value === 'object') {
    if ('value' in value) return formatValue(value.value)
    if ('VALUE' in value) return formatValue(value.VALUE)
    if ('text' in value) return formatValue(value.text)
    if ('name' in value) return formatValue(value.name)
    return JSON.stringify(value)
  }
  return String(value)
}

export function buildRenderValues({ html = '', records = {}, manualValues = {}, mappings = {} } = {}) {
  const placeholders = extractPlaceholders(`${html} ${Object.keys(mappings).join(' ')}`)
  const values = {}

  for (const placeholder of placeholders) {
    const mapped = mappings[placeholder.raw] || mappings[placeholder.canonical]
    const source = mapped ? normalizePlaceholder(`{{${mapped}}}`) : placeholder
    if (!source) continue

    const rawValue =
      source.entity === 'manual'
        ? getByPath(manualValues, source.field)
        : getByPath(records[source.entity], source.field)

    values[placeholder.raw] = formatValue(rawValue)
  }

  return values
}

export function renderTemplateHtml(html = '', values = {}) {
  return String(html).replace(/\{\{\s*([a-zA-Z_][\w-]*(?:\.[\w.-]+)+)\s*\}\}/g, (match, key) => {
    const normalized = normalizePlaceholder(`{{${key}}}`)
    if (!normalized) return match
    if (!Object.prototype.hasOwnProperty.call(values, normalized.raw)) return match
    return escapeHtml(values[normalized.raw])
  })
}

export function summarizeRecord(record = {}, fields = []) {
  const labels = []
  const fieldCodes = new Set(fields.map((field) => field.code || field.name).filter(Boolean))
  const preferred = ['title', 'name', 'lastName', 'secondName', 'companyTitle', 'opportunity', 'phone', 'email']

  for (const key of preferred) {
    if (record[key] != null) labels.push(formatValue(record[key]))
  }

  if (!labels.length) {
    for (const key of Object.keys(record)) {
      if (fieldCodes.size && !fieldCodes.has(key)) continue
      const value = formatValue(record[key])
      if (value) labels.push(value)
      if (labels.length >= 3) break
    }
  }

  return labels.filter(Boolean).slice(0, 3).join(' · ') || `ID ${record.id || record.ID || ''}`.trim()
}
