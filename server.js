import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import express from 'express'
import JSZip from 'jszip'
import mammoth from 'mammoth'
import multer from 'multer'
import { PDFParse } from 'pdf-parse'

import {
  CRM_ENTITIES,
  buildRenderValues,
  extractPlaceholders,
  renderTemplateHtml,
  sanitizeEditableHtml,
  stripHtml,
  summarizeRecord,
  textToHtml,
} from './lib/template-utils.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 3000)
const VIBE_API = process.env.VIBE_API || 'https://vibecode.bitrix24.tech'
const VIBE_APP_KEY = process.env.VIBE_APP_KEY || process.env.VIBE_KEY || ''
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data')
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
const TEMPLATE_STORE = path.join(DATA_DIR, 'templates.json')
const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES || 25 * 1024 * 1024)
const ENTITY_LIST = Object.keys(CRM_ENTITIES)

const app = express()
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
})

app.use(express.json({ limit: '2mb' }))
app.use(express.urlencoded({ extended: true }))
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }))

async function ensureStorage() {
  await fs.mkdir(UPLOAD_DIR, { recursive: true })
  try {
    await fs.access(TEMPLATE_STORE)
  } catch {
    await fs.writeFile(TEMPLATE_STORE, '[]\n')
  }
}

async function readTemplates() {
  await ensureStorage()
  const raw = await fs.readFile(TEMPLATE_STORE, 'utf8')
  return JSON.parse(raw || '[]')
}

async function writeTemplates(templates) {
  await ensureStorage()
  await fs.writeFile(TEMPLATE_STORE, `${JSON.stringify(templates, null, 2)}\n`)
}

function jsonError(res, status, code, message, details) {
  res.status(status).json({ success: false, error: { code, message, details } })
}

function getGatewayAuthorization(req) {
  const raw = req.headers['x-vibe-authorization']
  if (!raw) return ''
  return String(Array.isArray(raw) ? raw[0] : raw)
}

function getUserContext(req) {
  const encodedName = req.headers['x-vibe-user-name-encoded']
  const displayName = encodedName ? decodeURIComponent(String(encodedName)) : ''
  return {
    bitrixUserId: req.headers['x-vibe-user-id'] ? String(req.headers['x-vibe-user-id']) : null,
    portalId: req.headers['x-vibe-portal-id'] ? String(req.headers['x-vibe-portal-id']) : null,
    role: req.headers['x-vibe-user-role'] ? String(req.headers['x-vibe-user-role']) : null,
    displayName,
  }
}

async function vibeRequest(req, endpoint, options = {}) {
  if (!VIBE_APP_KEY) {
    const error = new Error('VIBE_APP_KEY is not configured')
    error.status = 500
    error.payload = { code: 'MISSING_VIBE_APP_KEY' }
    throw error
  }

  const headers = {
    'X-Api-Key': VIBE_APP_KEY,
    Accept: 'application/json',
    ...(options.headers || {}),
  }
  const gatewayAuthorization = getGatewayAuthorization(req)
  if (gatewayAuthorization) {
    headers.Authorization = gatewayAuthorization
  }
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }

  const response = await fetch(`${VIBE_API}${endpoint}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  const text = await response.text()
  let payload
  try {
    payload = text ? JSON.parse(text) : {}
  } catch {
    payload = { success: false, error: { code: 'NON_JSON_RESPONSE', message: text } }
  }

  if (!response.ok || payload.success === false) {
    const error = new Error(payload?.error?.message || `VibeCode request failed with ${response.status}`)
    error.status = response.status || 502
    error.payload = payload?.error || payload
    throw error
  }

  return payload
}

function normalizeFields(rawFields) {
  if (Array.isArray(rawFields)) {
    return rawFields.map((field) => ({
      code: field.code || field.name || field.id,
      title: field.title || field.label || field.name || field.code || field.id,
      type: field.type || field.dataType || field.fieldType || 'unknown',
      required: Boolean(field.required || field.isRequired),
    }))
  }

  return Object.entries(rawFields || {}).map(([code, field]) => ({
    code,
    title: field.title || field.label || field.formLabel || field.listLabel || code,
    type: field.type || field.dataType || field.fieldType || 'unknown',
    required: Boolean(field.required || field.isRequired),
  }))
}

function assertEntity(entity) {
  if (!ENTITY_LIST.includes(entity)) {
    const error = new Error('Unsupported CRM entity')
    error.status = 400
    error.payload = { code: 'UNSUPPORTED_ENTITY', supported: ENTITY_LIST }
    throw error
  }
}

function inferEntityFromPlacement(placement = '') {
  if (placement.includes('DEAL')) return 'deals'
  if (placement.includes('COMPANY')) return 'companies'
  if (placement.includes('CONTACT')) return 'contacts'
  return null
}

function safeFileExtension(originalName = '') {
  return path.extname(originalName).toLowerCase().replace(/[^.\w]/g, '')
}

function assertSupportedFile(file) {
  const ext = safeFileExtension(file.originalname)
  const supported = new Set(['.doc', '.docx', '.pdf', '.xls', '.xlsx', '.csv'])
  if (!supported.has(ext)) {
    const error = new Error('Поддерживаются файлы .doc, .docx, .xls, .xlsx, .csv и .pdf')
    error.status = 400
    error.payload = { code: 'UNSUPPORTED_TEMPLATE_FORMAT' }
    throw error
  }
  return ext
}

function xmlText(value = '') {
  return String(value)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

async function extractXlsxText(buffer) {
  const zip = await JSZip.loadAsync(buffer)
  const sharedXml = zip.file('xl/sharedStrings.xml')
    ? await zip.file('xl/sharedStrings.xml').async('string')
    : ''
  const sharedStrings = [...sharedXml.matchAll(/<si[\s\S]*?<\/si>/g)].map((match) =>
    xmlText(match[0].replace(/<\/t>\s*<t[^>]*>/g, ' ')),
  )

  const sheetNames = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort()
  const rows = []

  for (const sheetName of sheetNames.slice(0, 8)) {
    const sheetXml = await zip.file(sheetName).async('string')
    const sheetRows = [...sheetXml.matchAll(/<row[\s\S]*?<\/row>/g)].slice(0, 200)
    rows.push(`Лист ${sheetName.match(/sheet(\d+)/)?.[1] || ''}`.trim())

    for (const row of sheetRows) {
      const cells = [...row[0].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)].map((cell) => {
        const attrs = cell[1]
        const body = cell[2]
        const value = body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] || body.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1]
        if (!value) return ''
        if (attrs.includes('t="s"')) return sharedStrings[Number(value)] || ''
        return xmlText(value)
      })
      const line = cells.map((cell) => cell.trim()).filter(Boolean).join(' | ')
      if (line) rows.push(line)
    }
  }

  return rows.join('\n')
}

async function extractTemplateText(file, ext) {
  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer: file.buffer })
    return {
      text: result.value,
      warnings: result.messages?.map((message) => message.message || String(message)) || [],
    }
  }

  if (ext === '.xlsx') {
    return { text: await extractXlsxText(file.buffer), warnings: [] }
  }

  if (ext === '.pdf') {
    const parser = new PDFParse({ data: file.buffer })
    try {
      const result = await parser.getText()
      return { text: result.text || '', warnings: [] }
    } finally {
      await parser.destroy()
    }
  }

  if (ext === '.csv') {
    return { text: file.buffer.toString('utf8'), warnings: [] }
  }

  return {
    text: '',
    warnings: [
      'Устаревший бинарный формат загружен как оригинал. Для редактирования используйте область шаблона и плейсхолдеры; для лучшего извлечения текста сохраните файл как DOCX или XLSX.',
    ],
  }
}

function publicTemplate(template) {
  return {
    id: template.id,
    title: template.title,
    originalName: template.originalName,
    extension: template.extension,
    contentHtml: template.contentHtml,
    placeholders: extractPlaceholders(template.contentHtml),
    mappings: template.mappings || {},
    settings: template.settings || {},
    warnings: template.warnings || [],
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
    createdBy: template.createdBy,
  }
}

async function getFields(req, entity) {
  assertEntity(entity)
  const payload = await vibeRequest(req, `/v1/${entity}/fields`)
  return normalizeFields(payload.data)
}

async function getRecord(req, entity, id) {
  assertEntity(entity)
  const payload = await vibeRequest(req, `/v1/${entity}/${encodeURIComponent(id)}`)
  return payload.data
}

app.get('/health', (_req, res) => {
  res.json({ success: true, status: 'ok' })
})

app.get('/api/config', (_req, res) => {
  res.json({
    success: true,
    data: {
      entities: CRM_ENTITIES,
      maxUploadBytes: MAX_UPLOAD_BYTES,
      vibeConfigured: Boolean(VIBE_APP_KEY),
    },
  })
})

app.get('/api/me', async (req, res) => {
  try {
    const payload = await vibeRequest(req, '/v1/me')
    res.json({ success: true, data: { ...payload.data, gatewayUser: getUserContext(req) } })
  } catch (error) {
    jsonError(res, error.status || 502, error.payload?.code || 'ME_FAILED', error.message, error.payload)
  }
})

app.get('/api/entities/:entity/fields', async (req, res) => {
  try {
    const fields = await getFields(req, req.params.entity)
    res.json({ success: true, data: fields })
  } catch (error) {
    jsonError(res, error.status || 502, error.payload?.code || 'FIELDS_FAILED', error.message, error.payload)
  }
})

app.get('/api/entities/:entity/records', async (req, res) => {
  try {
    const { entity } = req.params
    assertEntity(entity)
    const limit = Math.min(Number(req.query.limit || 50), 100)
    const payload = await vibeRequest(req, `/v1/${entity}?limit=${limit}&order[id]=desc`)
    const fields = await getFields(req, entity).catch(() => [])
    const data = (payload.data || []).map((record) => ({
      id: record.id || record.ID,
      label: summarizeRecord(record, fields),
      record,
    }))
    res.json({ success: true, data, total: payload.total })
  } catch (error) {
    jsonError(res, error.status || 502, error.payload?.code || 'RECORDS_FAILED', error.message, error.payload)
  }
})

app.get('/api/entities/:entity/records/:id', async (req, res) => {
  try {
    const record = await getRecord(req, req.params.entity, req.params.id)
    res.json({ success: true, data: record })
  } catch (error) {
    jsonError(res, error.status || 502, error.payload?.code || 'RECORD_FAILED', error.message, error.payload)
  }
})

app.get('/api/context', async (req, res) => {
  try {
    const placement = String(req.query.placement || '')
    const entityId = req.query.entityId ? String(req.query.entityId) : ''
    const entity = req.query.entity ? String(req.query.entity) : inferEntityFromPlacement(placement)

    if (!entity || !entityId) {
      return res.json({ success: true, data: { placement, entity: null, records: {} } })
    }

    assertEntity(entity)
    const records = { [entity]: await getRecord(req, entity, entityId) }

    if (entity === 'deals') {
      const deal = records.deals
      const companyId = deal.companyId || deal.COMPANY_ID
      const contactId = deal.contactId || deal.CONTACT_ID
      if (companyId) {
        records.companies = await getRecord(req, 'companies', companyId).catch(() => null)
      }
      if (contactId) {
        records.contacts = await getRecord(req, 'contacts', contactId).catch(() => null)
      }
    }

    res.json({ success: true, data: { placement, entity, entityId, records } })
  } catch (error) {
    jsonError(res, error.status || 502, error.payload?.code || 'CONTEXT_FAILED', error.message, error.payload)
  }
})

app.get('/api/templates', async (_req, res) => {
  const templates = await readTemplates()
  res.json({ success: true, data: templates.map(publicTemplate) })
})

app.post('/api/templates', upload.single('template'), async (req, res) => {
  try {
    if (!req.file) return jsonError(res, 400, 'MISSING_FILE', 'Загрузите файл шаблона')

    const ext = assertSupportedFile(req.file)
    const id = crypto.randomUUID()
    const storageName = `${id}${ext}`
    const savedPath = path.join(UPLOAD_DIR, storageName)
    const extracted = await extractTemplateText(req.file, ext)
    const title = String(req.body.title || '').trim() || req.file.originalname.replace(/\.[^.]+$/, '')
    const contentHtml = textToHtml(extracted.text)
    const template = {
      id,
      title,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      extension: ext,
      storageName,
      contentHtml,
      mappings: {},
      settings: {
        entityTypes: ENTITY_LIST,
      },
      warnings: extracted.warnings,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: getUserContext(req),
    }

    await ensureStorage()
    await fs.writeFile(savedPath, req.file.buffer)
    const templates = await readTemplates()
    templates.unshift(template)
    await writeTemplates(templates)

    res.status(201).json({ success: true, data: publicTemplate(template) })
  } catch (error) {
    jsonError(res, error.status || 500, error.payload?.code || 'UPLOAD_FAILED', error.message, error.payload)
  }
})

app.put('/api/templates/:id', async (req, res) => {
  try {
    const templates = await readTemplates()
    const index = templates.findIndex((template) => template.id === req.params.id)
    if (index === -1) return jsonError(res, 404, 'TEMPLATE_NOT_FOUND', 'Шаблон не найден')

    const current = templates[index]
    const next = {
      ...current,
      title: String(req.body.title || current.title).trim(),
      contentHtml: sanitizeEditableHtml(String(req.body.contentHtml || current.contentHtml)),
      mappings: req.body.mappings && typeof req.body.mappings === 'object' ? req.body.mappings : current.mappings,
      settings: req.body.settings && typeof req.body.settings === 'object' ? req.body.settings : current.settings,
      updatedAt: new Date().toISOString(),
    }
    templates[index] = next
    await writeTemplates(templates)
    res.json({ success: true, data: publicTemplate(next) })
  } catch (error) {
    jsonError(res, 500, 'SAVE_FAILED', error.message)
  }
})

app.delete('/api/templates/:id', async (req, res) => {
  try {
    const templates = await readTemplates()
    const template = templates.find((item) => item.id === req.params.id)
    if (!template) return jsonError(res, 404, 'TEMPLATE_NOT_FOUND', 'Шаблон не найден')

    await writeTemplates(templates.filter((item) => item.id !== req.params.id))
    await fs.rm(path.join(UPLOAD_DIR, template.storageName), { force: true })
    res.json({ success: true })
  } catch (error) {
    jsonError(res, 500, 'DELETE_FAILED', error.message)
  }
})

app.post('/api/templates/:id/render', async (req, res) => {
  try {
    const templates = await readTemplates()
    const template = templates.find((item) => item.id === req.params.id)
    if (!template) return jsonError(res, 404, 'TEMPLATE_NOT_FOUND', 'Шаблон не найден')

    const requestedRecords = req.body.records || {}
    const records = {}
    for (const entity of ENTITY_LIST) {
      if (requestedRecords[entity]) {
        records[entity] = await getRecord(req, entity, requestedRecords[entity])
      } else if (req.body.recordData?.[entity]) {
        records[entity] = req.body.recordData[entity]
      }
    }

    const contentHtml = sanitizeEditableHtml(String(req.body.contentHtml || template.contentHtml))
    const values = buildRenderValues({
      html: contentHtml,
      records,
      manualValues: req.body.manualValues || {},
      mappings: req.body.mappings || template.mappings || {},
    })
    const renderedHtml = renderTemplateHtml(contentHtml, values)

    res.json({
      success: true,
      data: {
        html: renderedHtml,
        text: stripHtml(renderedHtml),
        values,
      },
    })
  } catch (error) {
    jsonError(res, error.status || 502, error.payload?.code || 'RENDER_FAILED', error.message, error.payload)
  }
})

app.get('/api/templates/:id/download-original', async (req, res) => {
  try {
    const templates = await readTemplates()
    const template = templates.find((item) => item.id === req.params.id)
    if (!template) return jsonError(res, 404, 'TEMPLATE_NOT_FOUND', 'Шаблон не найден')
    res.download(path.join(UPLOAD_DIR, template.storageName), template.originalName)
  } catch (error) {
    jsonError(res, 500, 'DOWNLOAD_FAILED', error.message)
  }
})

app.post('/api/render', (req, res) => {
  const values = buildRenderValues({
    html: req.body.html || '',
    records: req.body.records || {},
    manualValues: req.body.manualValues || {},
    mappings: req.body.mappings || {},
  })
  const html = renderTemplateHtml(req.body.html || '', values)
  res.json({ success: true, data: { html, text: stripHtml(html), values } })
})

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    return jsonError(res, 400, error.code, error.message)
  }
  jsonError(res, 500, 'UNHANDLED_ERROR', error.message)
})

await ensureStorage()
app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Document builder listening on port ${PORT}`)
})
