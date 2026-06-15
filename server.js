import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const PORT = Number(process.env.PORT || 3000)
const VIBE_API_BASE = process.env.VIBE_API_BASE || 'https://vibecode.bitrix24.tech'
const VIBE_API_KEY = process.env.VIBE_API_KEY || process.env.VIBE_APP_KEY

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '2mb' }))

const crmEntities = {
  deals: {
    label: 'Сделки',
    select: ['id', 'title', 'stageId', 'opportunity', 'currencyId', 'companyId', 'contactId', 'contactIds'],
  },
  companies: {
    label: 'Компании',
    select: ['id', 'title', 'phone', 'email', 'assignedById'],
  },
  contacts: {
    label: 'Клиенты / контакты',
    select: ['id', 'name', 'lastName', 'secondName', 'phone', 'email', 'companyId'],
  },
}

function pickSessionHeader(req) {
  return req.headers['x-vibe-authorization'] || req.headers['authorization']
}

function ensureApiKey() {
  if (!VIBE_API_KEY) {
    const err = new Error('VIBE_API_KEY is not configured on the server')
    err.status = 500
    err.code = 'MISSING_VIBE_API_KEY'
    throw err
  }
}

async function vibeFetch(req, apiPath, options = {}) {
  ensureApiKey()

  const headers = new Headers(options.headers || {})
  headers.set('X-Api-Key', VIBE_API_KEY)

  const session = pickSessionHeader(req)
  if (session) {
    headers.set('Authorization', String(session).replace(/^Bearer\s+/i, 'Bearer '))
  }

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(`${VIBE_API_BASE}${apiPath}`, {
    ...options,
    headers,
  })

  const contentType = response.headers.get('content-type') || ''
  const payload = contentType.includes('application/json')
    ? await response.json()
    : { success: response.ok, data: await response.text() }

  if (!response.ok) {
    const err = new Error(payload?.error?.message || `VibeCode API returned ${response.status}`)
    err.status = response.status
    err.payload = payload
    throw err
  }

  return payload
}

function requireEntity(req, _res, next) {
  const entity = req.params.entity
  if (!crmEntities[entity]) {
    const err = new Error('Unsupported CRM entity')
    err.status = 404
    err.code = 'UNSUPPORTED_ENTITY'
    return next(err)
  }
  return next()
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

app.get('/api/me', async (req, res, next) => {
  try {
    const payload = await vibeFetch(req, '/v1/me')
    res.json(payload)
  } catch (err) {
    next(err)
  }
})

app.get('/api/crm/entities', (_req, res) => {
  res.json({ success: true, data: crmEntities })
})

app.get('/api/crm/:entity/fields', requireEntity, async (req, res, next) => {
  try {
    const payload = await vibeFetch(req, `/v1/${req.params.entity}/fields`)
    res.json(payload)
  } catch (err) {
    next(err)
  }
})

app.get('/api/crm/:entity', requireEntity, async (req, res, next) => {
  try {
    const config = crmEntities[req.params.entity]
    const params = new URLSearchParams()
    params.set('limit', String(Math.min(Number(req.query.limit || 50), 100)))
    params.set('select', config.select.join(','))
    const payload = await vibeFetch(req, `/v1/${req.params.entity}?${params.toString()}`)
    res.json(payload)
  } catch (err) {
    next(err)
  }
})

app.get('/api/crm/:entity/:id', requireEntity, async (req, res, next) => {
  try {
    const params = new URLSearchParams()
    if (req.params.entity === 'deals') {
      params.set('include', 'company,contact')
    }
    const suffix = params.toString() ? `?${params.toString()}` : ''
    const payload = await vibeFetch(req, `/v1/${req.params.entity}/${encodeURIComponent(req.params.id)}${suffix}`)
    res.json(payload)
  } catch (err) {
    next(err)
  }
})

const distPath = path.join(__dirname, 'dist')
app.use(express.static(distPath, {
  extensions: ['html'],
  maxAge: '1h',
}))

app.get('*splat', (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'))
})

app.use((err, _req, res, _next) => {
  const status = err.status || 500
  res.status(status).json({
    success: false,
    error: {
      code: err.code || err.payload?.error?.code || 'APP_ERROR',
      message: err.message || 'Unexpected error',
      details: err.payload?.error,
    },
  })
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Document builder is listening on :${PORT}`)
})
