import mammoth from 'mammoth'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import React, { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
import { saveAs } from 'file-saver'
import { readSheet } from 'read-excel-file/browser'
import writeXlsxFile, { type SheetData } from 'write-excel-file/browser'

type EntityKey = 'deal' | 'company' | 'contact'
type TemplateKind = 'empty' | 'html' | 'text' | 'excel' | 'pdf'

type FieldInfo = {
  key: string
  title: string
  type?: string
  isRequired?: boolean
  isReadOnly?: boolean
}

type CrmRecord = Record<string, unknown> & {
  id?: string | number
  title?: string
  name?: string
  lastName?: string
  companyId?: string | number
  contactId?: string | number
}

type Mapping = {
  placeholder: string
  entity: EntityKey
  field: string
  mode: 'auto' | 'manual'
  manualValue: string
  page: number
  x: number
  y: number
}

type PlacementContext = {
  entity: EntityKey
  id: string
} | null

const entityConfig: Record<EntityKey, { endpoint: string; title: string; placeholderPrefix: string }> = {
  deal: { endpoint: 'deals', title: 'Сделка', placeholderPrefix: 'deal' },
  company: { endpoint: 'companies', title: 'Компания', placeholderPrefix: 'company' },
  contact: { endpoint: 'contacts', title: 'Клиент', placeholderPrefix: 'contact' },
}

const sampleTemplate = `<h1>Коммерческое предложение</h1>
<p>Сделка: <strong>{{deal.title}}</strong></p>
<p>Сумма: {{deal.opportunity}} {{deal.currencyId}}</p>
<p>Компания: {{company.title}}</p>
<p>Клиент: {{contact.name}} {{contact.lastName}}</p>
<p>Телефон: {{contact.phone}}</p>`

const storageKey = 'bitrix24-document-builder-state-v1'

function getRecordTitle(record: CrmRecord, entity: EntityKey) {
  if (!record) return 'Не выбрано'
  if (entity === 'contact') {
    const name = [record.name, record.lastName].filter(Boolean).join(' ')
    return name || `Контакт #${record.id}`
  }
  return String(record.title || record.name || `#${record.id}`)
}

function normalizeFields(payload: unknown): FieldInfo[] {
  const data = (payload as { data?: unknown })?.data ?? payload
  const source = Array.isArray(data) ? data : Object.entries((data || {}) as Record<string, unknown>)

  return source
    .map((entry) => {
      if (Array.isArray(entry)) {
        const [key, value] = entry
        const item = (value || {}) as Record<string, unknown>
        return {
          key,
          title: String(item.title || item.formLabel || item.listLabel || item.name || item.upperName || key),
          type: item.type ? String(item.type) : undefined,
          isRequired: Boolean(item.isRequired),
          isReadOnly: Boolean(item.isReadOnly),
        }
      }

      const item = entry as Record<string, unknown>
      const key = String(item.name || item.id || item.code || item.key || '')
      return {
        key,
        title: String(item.title || item.formLabel || item.listLabel || key),
        type: item.type ? String(item.type) : undefined,
        isRequired: Boolean(item.isRequired),
        isReadOnly: Boolean(item.isReadOnly),
      }
    })
    .filter((field) => field.key)
    .sort((a, b) => a.title.localeCompare(b.title, 'ru'))
}

function extractRecords(payload: unknown): CrmRecord[] {
  const data = (payload as { data?: unknown })?.data
  return Array.isArray(data) ? (data as CrmRecord[]) : []
}

function extractPlaceholdersFromText(text: string) {
  const found = new Set<string>()
  const regex = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(text))) {
    found.add(match[1])
  }
  return [...found]
}

function htmlToText(html: string) {
  const element = document.createElement('div')
  element.innerHTML = html
  return element.textContent || element.innerText || ''
}

function valueToString(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) {
    return value.map(valueToString).filter(Boolean).join(', ')
  }
  if (typeof value === 'object') {
    const objectValue = value as Record<string, unknown>
    if ('value' in objectValue) return valueToString(objectValue.value)
    return JSON.stringify(value)
  }
  return String(value)
}

function replacePlaceholders(input: string, mappings: Mapping[], records: Record<EntityKey, CrmRecord | null>) {
  return input.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_whole, token: string) => {
    const mapping = mappings.find((item) => item.placeholder === token)
    if (!mapping) return ''
    if (mapping.mode === 'manual') return mapping.manualValue
    return valueToString(records[mapping.entity]?.[mapping.field])
  })
}

function makeInitialMapping(placeholder: string, fields: Record<EntityKey, FieldInfo[]>): Mapping {
  const [prefix, ...rest] = placeholder.split('.')
  const requestedField = rest.join('.')
  const entity = (Object.entries(entityConfig).find(([, config]) => config.placeholderPrefix === prefix)?.[0] ||
    'deal') as EntityKey
  const field = fields[entity]?.find((item) => item.key === requestedField)?.key || requestedField || 'title'

  return {
    placeholder,
    entity,
    field,
    mode: 'auto',
    manualValue: '',
    page: 1,
    x: 72,
    y: 720,
  }
}

function downloadBlob(blob: Blob, filename: string) {
  saveAs(blob, filename)
}

function readPlacementContext(): PlacementContext {
  const params = new URLSearchParams(window.location.search)
  const placement = params.get('placement') || ''
  const rawOptions = params.get('placement_options')
  if (!rawOptions) return null

  try {
    const options = JSON.parse(rawOptions) as Record<string, unknown>
    const id = valueToString(options.ID || options.id || options.ENTITY_ID || options.entityId)
    if (!id) return null

    if (placement.includes('CRM_DEAL')) return { entity: 'deal', id }
    if (placement.includes('CRM_COMPANY')) return { entity: 'company', id }
    if (placement.includes('CRM_CONTACT')) return { entity: 'contact', id }
  } catch {
    return null
  }

  return null
}

export default function App() {
  const editorRef = useRef<HTMLDivElement>(null)
  const [placementContext] = useState<PlacementContext>(() => readPlacementContext())
  const [portal, setPortal] = useState('Битрикс24')
  const [authError, setAuthError] = useState('')
  const [activeEntity, setActiveEntity] = useState<EntityKey>('deal')
  const [fieldSearch, setFieldSearch] = useState('')
  const [templateName, setTemplateName] = useState('Новый шаблон')
  const [templateKind, setTemplateKind] = useState<TemplateKind>('html')
  const [editorHtml, setEditorHtml] = useState(sampleTemplate)
  const [excelRows, setExcelRows] = useState<string[][]>([])
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null)
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState('')
  const [fields, setFields] = useState<Record<EntityKey, FieldInfo[]>>({ deal: [], company: [], contact: [] })
  const [records, setRecords] = useState<Record<EntityKey, CrmRecord[]>>({ deal: [], company: [], contact: [] })
  const [selectedIds, setSelectedIds] = useState<Record<EntityKey, string>>({ deal: '', company: '', contact: '' })
  const [selectedRecords, setSelectedRecords] = useState<Record<EntityKey, CrmRecord | null>>({
    deal: null,
    company: null,
    contact: null,
  })
  const [mappings, setMappings] = useState<Mapping[]>([])
  const [renderedHtml, setRenderedHtml] = useState('')
  const [status, setStatus] = useState('Готово к настройке шаблона')

  useEffect(() => {
    const saved = localStorage.getItem(storageKey)
    if (!saved) return
    try {
      const state = JSON.parse(saved)
      setTemplateName(state.templateName || 'Новый шаблон')
      setTemplateKind(state.templateKind || 'html')
      setEditorHtml(state.editorHtml || sampleTemplate)
      setExcelRows(state.excelRows || [])
      setMappings(state.mappings || [])
    } catch {
      localStorage.removeItem(storageKey)
    }
  }, [])

  useEffect(() => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        templateName,
        templateKind,
        editorHtml,
        excelRows,
        mappings,
      }),
    )
  }, [templateName, templateKind, editorHtml, excelRows, mappings])

  useEffect(() => {
    async function loadInitialData() {
      try {
        setStatus('Получаю данные портала и CRM-поля...')
        const meResponse = await fetch('/api/me')
        const mePayload = await meResponse.json()
        if (!meResponse.ok) throw new Error(mePayload?.error?.message || 'Не удалось авторизоваться')
        setPortal(mePayload?.data?.portal || 'Битрикс24')

        const entries = await Promise.all(
          (Object.keys(entityConfig) as EntityKey[]).map(async (entity) => {
            const endpoint = entityConfig[entity].endpoint
            const [fieldResponse, recordResponse] = await Promise.all([
              fetch(`/api/crm/${endpoint}/fields`),
              fetch(`/api/crm/${endpoint}?limit=50`),
            ])
            const fieldPayload = await fieldResponse.json()
            const recordPayload = await recordResponse.json()
            if (!fieldResponse.ok) throw new Error(fieldPayload?.error?.message || `Не удалось получить поля ${endpoint}`)
            if (!recordResponse.ok) throw new Error(recordPayload?.error?.message || `Не удалось получить записи ${endpoint}`)
            return [entity, normalizeFields(fieldPayload), extractRecords(recordPayload)] as const
          }),
        )

        setFields(Object.fromEntries(entries.map(([entity, entityFields]) => [entity, entityFields])) as Record<
          EntityKey,
          FieldInfo[]
        >)
        setRecords(Object.fromEntries(entries.map(([entity, , entityRecords]) => [entity, entityRecords])) as Record<
          EntityKey,
          CrmRecord[]
        >)
        setStatus('CRM-поля загружены. Выберите записи и настройте шаблон.')
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : 'Ошибка загрузки данных')
        setStatus('Работаю в режиме ручного шаблона без CRM-данных.')
      }
    }

    loadInitialData()
  }, [])

  useEffect(() => {
    if (!placementContext) return
    if (selectedIds[placementContext.entity] === placementContext.id) return
    selectRecord(placementContext.entity, placementContext.id)
  }, [placementContext, records, selectedIds])

  useEffect(() => {
    const text = templateKind === 'excel' ? excelRows.flat().join('\n') : htmlToText(editorHtml) + editorHtml
    const placeholders = extractPlaceholdersFromText(text)
    setMappings((current) => {
      const kept = current.filter((mapping) => placeholders.includes(mapping.placeholder))
      const missing = placeholders
        .filter((placeholder) => !kept.some((mapping) => mapping.placeholder === placeholder))
        .map((placeholder) => makeInitialMapping(placeholder, fields))
      return [...kept, ...missing]
    })
  }, [editorHtml, excelRows, templateKind, fields])

  useEffect(() => {
    setRenderedHtml(replacePlaceholders(editorHtml, mappings, selectedRecords))
  }, [editorHtml, mappings, selectedRecords])

  const filteredFields = useMemo(() => {
    const query = fieldSearch.trim().toLowerCase()
    return fields[activeEntity].filter((field) => {
      if (!query) return true
      return `${field.key} ${field.title} ${field.type || ''}`.toLowerCase().includes(query)
    })
  }, [activeEntity, fieldSearch, fields])

  const renderedExcelRows = useMemo(
    () => excelRows.map((row) => row.map((cell) => replacePlaceholders(String(cell || ''), mappings, selectedRecords))),
    [excelRows, mappings, selectedRecords],
  )

  function updateMapping(placeholder: string, patch: Partial<Mapping>) {
    setMappings((current) => current.map((mapping) => (mapping.placeholder === placeholder ? { ...mapping, ...patch } : mapping)))
  }

  function insertPlaceholder(field: FieldInfo, entity: EntityKey = activeEntity) {
    const token = `${entityConfig[entity].placeholderPrefix}.${field.key}`
    const placeholder = `{{${token}}}`
    if (templateKind === 'excel') {
      setExcelRows((rows) => {
        if (rows.length === 0) return [[placeholder]]
        const next = rows.map((row) => [...row])
        next[0][0] = `${next[0][0] || ''}${placeholder}`
        return next
      })
    } else {
      document.execCommand('insertText', false, placeholder)
      setEditorHtml(editorRef.current?.innerHTML || `${editorHtml}${placeholder}`)
    }
    setMappings((current) =>
      current.some((mapping) => mapping.placeholder === token) ? current : [...current, makeInitialMapping(token, fields)],
    )
  }

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return

    setTemplateName(file.name.replace(/\.[^.]+$/, ''))
    const extension = file.name.split('.').pop()?.toLowerCase()
    const bytes = await file.arrayBuffer()
    setPdfBytes(null)
    setPdfPreviewUrl('')

    try {
      if (extension === 'docx') {
        const result = await mammoth.convertToHtml({ arrayBuffer: bytes })
        setTemplateKind('html')
        setEditorHtml(result.value || '<p>Пустой DOCX-шаблон</p>')
        setStatus('DOCX загружен и преобразован в редактируемый HTML.')
        return
      }

      if (extension === 'xlsx') {
        const rows = await readSheet(file)
        setTemplateKind('excel')
        setExcelRows(rows.map((row: unknown[]) => row.map((cell: unknown) => valueToString(cell))))
        setStatus('Excel-файл загружен. Ячейки можно редактировать прямо в таблице.')
        return
      }

      if (extension === 'pdf') {
        setTemplateKind('pdf')
        setPdfBytes(bytes)
        setPdfPreviewUrl(URL.createObjectURL(file))
        setEditorHtml('<p>{{deal.title}}</p><p>{{company.title}}</p><p>{{contact.name}} {{contact.lastName}}</p>')
        setStatus('PDF загружен. Для вывода полей настройте координаты в маппинге.')
        return
      }

      if (extension === 'doc' || extension === 'xls') {
        setTemplateKind('text')
        setEditorHtml(
          `<h2>${file.name}</h2><p>Старый бинарный формат ${extension?.toUpperCase()} загружен как ручной шаблон. Скопируйте текст шаблона сюда и расставьте поля вида {{deal.title}}.</p>`,
        )
        setStatus('Старый бинарный формат открыт в ручном режиме редактирования.')
        return
      }

      const text = new TextDecoder().decode(bytes)
      setTemplateKind('text')
      setEditorHtml(text)
      setStatus('Файл загружен как текстовый шаблон.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Не удалось разобрать файл')
    } finally {
      event.target.value = ''
    }
  }

  async function selectRecord(entity: EntityKey, id: string) {
    setSelectedIds((current) => ({ ...current, [entity]: id }))
    if (!id) {
      setSelectedRecords((current) => ({ ...current, [entity]: null }))
      return
    }

    const cached = records[entity].find((record) => String(record.id) === id)
    setSelectedRecords((current) => ({ ...current, [entity]: cached || null }))

    try {
      const response = await fetch(`/api/crm/${entityConfig[entity].endpoint}/${id}`)
      const payload = await response.json()
      if (!response.ok) throw new Error(payload?.error?.message || 'Не удалось получить запись')
      const record = payload.data as CrmRecord
      setSelectedRecords((current) => ({ ...current, [entity]: record }))

      if (entity === 'deal') {
        await autoSelectDealRelations(record)
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Ошибка загрузки записи')
    }
  }

  async function autoSelectDealRelations(deal: CrmRecord) {
    const companyId = deal.companyId
    const contactId = deal.contactId || (Array.isArray(deal.contactIds) ? deal.contactIds[0] : undefined)
    const updates: Partial<Record<EntityKey, CrmRecord>> = {}
    const idUpdates: Partial<Record<EntityKey, string>> = {}

    await Promise.all(
      ([
        ['company', companyId],
        ['contact', contactId],
      ] as Array<[EntityKey, unknown]>).map(async ([entity, id]) => {
        if (!id) return
        const endpoint = entityConfig[entity].endpoint
        const response = await fetch(`/api/crm/${endpoint}/${id}`)
        if (!response.ok) return
        const payload = await response.json()
        updates[entity] = payload.data
        idUpdates[entity] = String(id)
      }),
    )

    if (Object.keys(updates).length) {
      setSelectedRecords((current) => ({ ...current, ...updates }))
      setSelectedIds((current) => ({ ...current, ...idUpdates }))
      setStatus('Связанные компания и клиент подтянуты из выбранной сделки.')
    }
  }

  function autoMapByNames() {
    setMappings((current) =>
      current.map((mapping) => {
        const tokenName = mapping.placeholder.split('.').pop()?.toLowerCase() || ''
        const entityFields = fields[mapping.entity]
        const match = entityFields.find(
          (field) => field.key.toLowerCase() === tokenName || field.title.toLowerCase() === tokenName,
        )
        return match ? { ...mapping, field: match.key, mode: 'auto' } : mapping
      }),
    )
    setStatus('Плейсхолдеры автоматически сопоставлены с похожими CRM-полями.')
  }

  function resetTemplate() {
    setTemplateKind('html')
    setTemplateName('Новый шаблон')
    setEditorHtml(sampleTemplate)
    setExcelRows([])
    setPdfBytes(null)
    setPdfPreviewUrl('')
    setStatus('Открыт демонстрационный шаблон.')
  }

  function downloadHtml() {
    const fullDocument = `<!doctype html><html><head><meta charset="utf-8"><title>${templateName}</title></head><body>${renderedHtml}</body></html>`
    downloadBlob(new Blob([fullDocument], { type: 'text/html;charset=utf-8' }), `${templateName || 'document'}.html`)
  }

  function downloadWordCompatibleDoc() {
    const content = `<!doctype html><html><head><meta charset="utf-8"></head><body>${renderedHtml}</body></html>`
    downloadBlob(new Blob([content], { type: 'application/msword;charset=utf-8' }), `${templateName || 'document'}.doc`)
  }

  async function downloadExcel() {
    const data: SheetData = renderedExcelRows.map((row) => row.map((cell) => ({ value: cell, type: String })))
    await writeXlsxFile(data).toFile(`${templateName || 'document'}.xlsx`)
  }

  async function downloadPdf() {
    if (!pdfBytes) return
    const document = await PDFDocument.load(pdfBytes)
    const font = await document.embedFont(StandardFonts.Helvetica)
    const pages = document.getPages()
    mappings.forEach((mapping) => {
      const page = pages[Math.max(0, Math.min(pages.length - 1, mapping.page - 1))]
      const value = mapping.mode === 'manual' ? mapping.manualValue : valueToString(selectedRecords[mapping.entity]?.[mapping.field])
      page.drawText(value, {
        x: Number(mapping.x) || 72,
        y: Number(mapping.y) || 720,
        size: 10,
        font,
        color: rgb(0.05, 0.09, 0.16),
      })
    })
    const bytes = await document.save()
    const pdfBlobPart = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    downloadBlob(new Blob([pdfBlobPart], { type: 'application/pdf' }), `${templateName || 'document'}.pdf`)
  }

  function downloadConfig() {
    const config = {
      templateName,
      templateKind,
      mappings,
      placeholders: mappings.map((mapping) => mapping.placeholder),
    }
    downloadBlob(new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' }), `${templateName || 'mapping'}.json`)
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Битрикс24 · {portal}</p>
          <h1>Конструктор документов</h1>
          <p>
            Загружайте DOCX, Excel и PDF-шаблоны, расставляйте плейсхолдеры и выводите значения из сделок,
            компаний и клиентов вручную или автоматически.
          </p>
        </div>
        <div className="hero-card">
          <span>Статус</span>
          <strong>{status}</strong>
        </div>
      </header>

      {authError && (
        <section className="notice">
          <strong>CRM-данные пока недоступны:</strong> {authError}. Можно подготовить шаблон вручную; после встраивания в
          Битрикс24 данные будут загружаться через авторизацию пользователя.
        </section>
      )}

      <main className="layout">
        <aside className="panel stack">
          <section>
            <h2>1. Шаблон</h2>
            <label className="upload-zone">
              <input accept=".doc,.docx,.xls,.xlsx,.pdf,.html,.txt" type="file" onChange={handleFileUpload} />
              <span>Загрузить DOC, DOCX, Excel или PDF</span>
              <small>DOCX/XLSX разбираются в редактор; PDF заполняется по координатам.</small>
            </label>
            <input
              className="text-input"
              value={templateName}
              onChange={(event) => setTemplateName(event.target.value)}
              placeholder="Название шаблона"
            />
            <button className="secondary" onClick={resetTemplate}>
              Открыть демо-шаблон
            </button>
          </section>

          <section>
            <h2>2. Данные CRM</h2>
            {(Object.keys(entityConfig) as EntityKey[]).map((entity) => (
              <label className="select-label" key={entity}>
                {entityConfig[entity].title}
                <select value={selectedIds[entity]} onChange={(event) => selectRecord(entity, event.target.value)}>
                  <option value="">Выберите запись</option>
                  {records[entity].map((record) => (
                    <option key={String(record.id)} value={String(record.id)}>
                      {getRecordTitle(record, entity)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <div className="selected-card">
              <strong>Выбрано</strong>
              <span>Сделка: {selectedRecords.deal ? getRecordTitle(selectedRecords.deal, 'deal') : 'не выбрана'}</span>
              <span>
                Компания: {selectedRecords.company ? getRecordTitle(selectedRecords.company, 'company') : 'не выбрана'}
              </span>
              <span>Клиент: {selectedRecords.contact ? getRecordTitle(selectedRecords.contact, 'contact') : 'не выбран'}</span>
            </div>
          </section>

          <section>
            <h2>3. Экспорт</h2>
            <div className="button-grid">
              <button onClick={downloadHtml}>HTML</button>
              <button onClick={downloadWordCompatibleDoc}>DOC</button>
              <button disabled={templateKind !== 'excel'} onClick={downloadExcel}>
                XLSX
              </button>
              <button disabled={!pdfBytes} onClick={downloadPdf}>
                PDF
              </button>
              <button className="secondary" onClick={downloadConfig}>
                JSON маппинг
              </button>
            </div>
          </section>
        </aside>

        <section className="workspace">
          <div className="workspace-header">
            <div>
              <p className="eyebrow">Редактор шаблона</p>
              <h2>{templateName}</h2>
            </div>
            <button className="secondary" onClick={() => setEditorHtml(editorRef.current?.innerHTML || editorHtml)}>
              Сохранить правки
            </button>
          </div>

          {templateKind === 'excel' ? (
            <div className="excel-editor">
              <table>
                <tbody>
                  {excelRows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={`${rowIndex}-${cellIndex}`}>
                          <input
                            value={cell}
                            onChange={(event) =>
                              setExcelRows((rows) =>
                                rows.map((existingRow, existingRowIndex) =>
                                  existingRowIndex === rowIndex
                                    ? existingRow.map((existingCell, existingCellIndex) =>
                                        existingCellIndex === cellIndex ? event.target.value : existingCell,
                                      )
                                    : existingRow,
                                ),
                              )
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : templateKind === 'pdf' ? (
            <div className="pdf-editor">
              {pdfPreviewUrl ? <iframe title="PDF preview" src={pdfPreviewUrl} /> : <div className="empty">PDF не загружен</div>}
              <div className="pdf-side">
                <h3>Слой полей PDF</h3>
                <p>Настройте страницу и координаты X/Y в таблице маппинга справа, затем скачайте заполненный PDF.</p>
                <div
                  className="document-editor compact"
                  contentEditable
                  ref={editorRef}
                  onBlur={() => setEditorHtml(editorRef.current?.innerHTML || '')}
                  dangerouslySetInnerHTML={{ __html: editorHtml }}
                />
              </div>
            </div>
          ) : (
            <div
              className="document-editor"
              contentEditable
              ref={editorRef}
              onInput={() => setEditorHtml(editorRef.current?.innerHTML || '')}
              dangerouslySetInnerHTML={{ __html: editorHtml }}
            />
          )}

          <div className="preview">
            <div>
              <p className="eyebrow">Предпросмотр с данными</p>
              <h3>Результат</h3>
            </div>
            {templateKind === 'excel' ? (
              <table className="preview-table">
                <tbody>
                  {renderedExcelRows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={`${rowIndex}-${cellIndex}`}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <article dangerouslySetInnerHTML={{ __html: renderedHtml }} />
            )}
          </div>
        </section>

        <aside className="panel stack">
          <section>
            <h2>CRM-поля</h2>
            <div className="tabs">
              {(Object.keys(entityConfig) as EntityKey[]).map((entity) => (
                <button
                  className={activeEntity === entity ? 'active' : ''}
                  key={entity}
                  onClick={() => setActiveEntity(entity)}
                >
                  {entityConfig[entity].title}
                </button>
              ))}
            </div>
            <input
              className="text-input"
              value={fieldSearch}
              onChange={(event) => setFieldSearch(event.target.value)}
              placeholder="Поиск поля"
            />
            <div className="field-list">
              {filteredFields.slice(0, 120).map((field) => (
                <button className="field-item" key={field.key} onClick={() => insertPlaceholder(field)}>
                  <strong>{field.title}</strong>
                  <span>
                    {entityConfig[activeEntity].placeholderPrefix}.{field.key}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="mapping-heading">
              <h2>Маппинг</h2>
              <button className="secondary" onClick={autoMapByNames}>
                Авто
              </button>
            </div>
            {mappings.length === 0 ? (
              <p className="muted">Добавьте плейсхолдеры вида {'{{deal.title}}'} в шаблон.</p>
            ) : (
              <div className="mapping-list">
                {mappings.map((mapping) => (
                  <div className="mapping-card" key={mapping.placeholder}>
                    <strong>{`{{${mapping.placeholder}}}`}</strong>
                    <div className="mapping-row">
                      <select
                        value={mapping.entity}
                        onChange={(event) => updateMapping(mapping.placeholder, { entity: event.target.value as EntityKey })}
                      >
                        {(Object.keys(entityConfig) as EntityKey[]).map((entity) => (
                          <option key={entity} value={entity}>
                            {entityConfig[entity].title}
                          </option>
                        ))}
                      </select>
                      <select
                        value={mapping.field}
                        onChange={(event) => updateMapping(mapping.placeholder, { field: event.target.value })}
                      >
                        {fields[mapping.entity].map((field) => (
                          <option key={field.key} value={field.key}>
                            {field.title}
                          </option>
                        ))}
                        {!fields[mapping.entity].some((field) => field.key === mapping.field) && (
                          <option value={mapping.field}>{mapping.field}</option>
                        )}
                      </select>
                    </div>
                    <div className="mapping-row">
                      <select
                        value={mapping.mode}
                        onChange={(event) => updateMapping(mapping.placeholder, { mode: event.target.value as 'auto' | 'manual' })}
                      >
                        <option value="auto">Автоматически из CRM</option>
                        <option value="manual">Ручное значение</option>
                      </select>
                      <input
                        disabled={mapping.mode === 'auto'}
                        value={mapping.manualValue}
                        onChange={(event) => updateMapping(mapping.placeholder, { manualValue: event.target.value })}
                        placeholder="Ручное значение"
                      />
                    </div>
                    {templateKind === 'pdf' && (
                      <div className="mapping-row coords">
                        <input
                          type="number"
                          min={1}
                          value={mapping.page}
                          onChange={(event) => updateMapping(mapping.placeholder, { page: Number(event.target.value) })}
                          title="Страница"
                        />
                        <input
                          type="number"
                          value={mapping.x}
                          onChange={(event) => updateMapping(mapping.placeholder, { x: Number(event.target.value) })}
                          title="X"
                        />
                        <input
                          type="number"
                          value={mapping.y}
                          onChange={(event) => updateMapping(mapping.placeholder, { y: Number(event.target.value) })}
                          title="Y"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </main>
    </div>
  )
}
