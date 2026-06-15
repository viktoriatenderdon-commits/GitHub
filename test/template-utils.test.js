import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  buildRenderValues,
  extractPlaceholders,
  renderTemplateHtml,
  sanitizeEditableHtml,
} from '../lib/template-utils.js'

describe('template utils', () => {
  it('extracts supported CRM placeholders and normalizes aliases', () => {
    const placeholders = extractPlaceholders('Договор {{deal.title}} для {{client.name}} / {{companies.title}}')

    assert.deepEqual(
      placeholders.map((placeholder) => [placeholder.raw, placeholder.entity, placeholder.field]),
      [
        ['client.name', 'contacts', 'name'],
        ['companies.title', 'companies', 'title'],
        ['deal.title', 'deals', 'title'],
      ],
    )
  })

  it('builds values from CRM records and manual fields', () => {
    const values = buildRenderValues({
      html: '{{deals.title}} {{companies.title}} {{manual.comment}}',
      records: {
        deals: { title: 'Поставка оборудования' },
        companies: { title: 'ООО Ромашка' },
      },
      manualValues: {
        comment: 'срочно',
      },
    })

    assert.deepEqual(values, {
      'companies.title': 'ООО Ромашка',
      'deals.title': 'Поставка оборудования',
      'manual.comment': 'срочно',
    })
  })

  it('renders escaped values into template HTML', () => {
    const html = renderTemplateHtml('<p>{{contacts.name}}</p>', {
      'contacts.name': '<Иван>',
    })

    assert.equal(html, '<p>&lt;Иван&gt;</p>')
  })

  it('removes executable HTML from editable content', () => {
    const sanitized = sanitizeEditableHtml('<p onclick="alert(1)">ok</p><script>alert(1)</script><a href="javascript:alert(1)">x</a>')

    assert.equal(sanitized, '<p>ok</p><a href="#">x</a>')
  })
})
