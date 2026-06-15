import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, Save, RefreshCw, Tag, Database, Edit3 } from 'lucide-react';
import Button from './Button.jsx';
import { fieldsApi, crmApi } from '../api/index.js';
import { showToast } from './Toast.jsx';

const SOURCE_LABELS = {
  crm: 'Из CRM',
  manual: 'Вручную',
  static: 'Статично'
};

const ENTITY_LABELS = {
  deal: 'Сделка',
  contact: 'Контакт',
  company: 'Компания'
};

export default function FieldMapper({ templateId, entityType = 'deal', initialFields = [] }) {
  const [fields, setFields] = useState(initialFields);
  const [crmFields, setCrmFields] = useState({ deal: [], contact: [], company: [] });
  const [saving, setSaving] = useState(false);
  const [addingNew, setAddingNew] = useState(false);
  const [newField, setNewField] = useState({ placeholder: '', label: '', source_type: 'crm', entity_type: entityType, crm_field: '', default_value: '' });

  useEffect(() => {
    setFields(initialFields);
  }, [initialFields]);

  useEffect(() => {
    const loadFields = async (type) => {
      try {
        const resp = await crmApi.getFields(type);
        if (resp.data) setCrmFields(prev => ({ ...prev, [type]: resp.data }));
      } catch (e) { /* ignore */ }
    };
    loadFields('deal');
    loadFields('contact');
    loadFields('company');
  }, []);

  const updateField = (id, key, value) => {
    setFields(prev => prev.map(f => f.id === id ? { ...f, [key]: value } : f));
  };

  const saveAll = async () => {
    setSaving(true);
    try {
      const resp = await fieldsApi.bulkUpdate(templateId, fields);
      setFields(resp.data);
      showToast('Настройки сохранены', 'success');
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteField = async (fieldId) => {
    try {
      await fieldsApi.delete(templateId, fieldId);
      setFields(prev => prev.filter(f => f.id !== fieldId));
      showToast('Поле удалено', 'info');
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  const addField = async () => {
    if (!newField.placeholder.trim()) {
      showToast('Введите имя плейсхолдера', 'warning');
      return;
    }
    try {
      const resp = await fieldsApi.create(templateId, newField);
      setFields(prev => [...prev, resp.data]);
      setNewField({ placeholder: '', label: '', source_type: 'crm', entity_type: entityType, crm_field: '', default_value: '' });
      setAddingNew(false);
      showToast('Поле добавлено', 'success');
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  const getCrmFieldOptions = (et) => {
    return crmFields[et] || [];
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ fontSize: '0.9rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Tag size={15} />
          Настройка полей ({fields.length})
        </h3>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button size="sm" variant="secondary" icon={Plus} onClick={() => setAddingNew(true)}>
            Добавить поле
          </Button>
          <Button size="sm" loading={saving} icon={Save} onClick={saveAll}>
            Сохранить
          </Button>
        </div>
      </div>

      {fields.length === 0 && !addingNew && (
        <div style={{
          textAlign: 'center', padding: '32px 16px',
          border: '2px dashed var(--border)',
          borderRadius: 8,
          color: 'var(--text-muted)'
        }}>
          <Tag size={24} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
          <div style={{ fontSize: '0.875rem' }}>Поля не обнаружены</div>
          <div style={{ fontSize: '0.8rem', marginTop: 4 }}>
            Добавьте плейсхолдеры <code style={{ background: '#f1f5f9', padding: '1px 4px', borderRadius: 3 }}>&#123;ИМЯ&#125;</code> в шаблон и нажмите «Пересканировать»
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {fields.map(field => (
          <FieldRow
            key={field.id}
            field={field}
            crmFields={getCrmFieldOptions(field.entity_type || entityType)}
            onChange={(key, val) => updateField(field.id, key, val)}
            onDelete={() => deleteField(field.id)}
          />
        ))}

        {addingNew && (
          <div style={{
            border: '1px solid var(--primary)',
            borderRadius: 8,
            padding: '12px 14px',
            background: 'var(--primary-light)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10
          }}>
            <div style={{ fontWeight: 500, fontSize: '0.85rem', color: 'var(--primary)' }}>Новое поле</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label style={labelStyle}>Плейсхолдер *</label>
                <input
                  placeholder="например: CLIENT_NAME"
                  value={newField.placeholder}
                  onChange={e => setNewField(p => ({ ...p, placeholder: e.target.value }))}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Заголовок</label>
                <input
                  placeholder="например: Имя клиента"
                  value={newField.label}
                  onChange={e => setNewField(p => ({ ...p, label: e.target.value }))}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Источник</label>
                <select value={newField.source_type} onChange={e => setNewField(p => ({ ...p, source_type: e.target.value }))} style={inputStyle}>
                  {Object.entries(SOURCE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              {newField.source_type === 'crm' && (
                <div>
                  <label style={labelStyle}>Объект CRM</label>
                  <select value={newField.entity_type} onChange={e => setNewField(p => ({ ...p, entity_type: e.target.value, crm_field: '' }))} style={inputStyle}>
                    {Object.entries(ENTITY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
              )}
              {newField.source_type === 'crm' && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={labelStyle}>Поле CRM</label>
                  <select value={newField.crm_field} onChange={e => setNewField(p => ({ ...p, crm_field: e.target.value }))} style={inputStyle}>
                    <option value="">— не выбрано —</option>
                    {getCrmFieldOptions(newField.entity_type).map(f => (
                      <option key={f.id} value={f.id}>{f.label} ({f.id})</option>
                    ))}
                  </select>
                </div>
              )}
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelStyle}>{newField.source_type === 'manual' ? 'Значение по умолчанию' : 'Значение по умолчанию (если CRM пусто)'}</label>
                <input
                  placeholder="Значение..."
                  value={newField.default_value}
                  onChange={e => setNewField(p => ({ ...p, default_value: e.target.value }))}
                  style={inputStyle}
                />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <Button size="sm" variant="secondary" onClick={() => setAddingNew(false)}>Отмена</Button>
              <Button size="sm" icon={Plus} onClick={addField}>Добавить</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function FieldRow({ field, crmFields, onChange, onDelete }) {
  const [expanded, setExpanded] = useState(false);

  const sourceColor = {
    crm: 'var(--primary)',
    manual: 'var(--warning)',
    static: 'var(--text-muted)'
  };

  return (
    <div style={{
      border: '1px solid var(--border)',
      borderRadius: 8,
      overflow: 'hidden',
      background: '#fff'
    }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 12px',
          cursor: 'pointer'
        }}
        onClick={() => setExpanded(e => !e)}
      >
        <code style={{
          background: '#f1f5f9',
          padding: '2px 6px',
          borderRadius: 4,
          fontSize: '0.78rem',
          fontFamily: 'monospace',
          color: 'var(--primary)',
          flexShrink: 0
        }}>
          {'{' + field.placeholder + '}'}
        </code>
        <span style={{ flex: 1, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {field.label || field.placeholder}
        </span>
        <span style={{
          fontSize: '0.72rem',
          color: sourceColor[field.source_type] || 'var(--text-muted)',
          background: '#f8fafc',
          padding: '2px 6px',
          borderRadius: 4,
          flexShrink: 0
        }}>
          {field.source_type === 'crm' && field.crm_field
            ? `${ENTITY_LABELS[field.entity_type]}: ${field.crm_field}`
            : SOURCE_LABELS[field.source_type] || field.source_type}
        </span>
        <button
          onClick={e => { e.stopPropagation(); onDelete(); }}
          style={{ color: 'var(--text-muted)', padding: 2, flexShrink: 0 }}
          title="Удалить поле"
        >
          <Trash2 size={14} />
        </button>
      </div>

      {expanded && (
        <div style={{
          borderTop: '1px solid var(--border)',
          padding: '12px 14px',
          background: '#fafafa',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 10
        }}>
          <div>
            <label style={labelStyle}>Заголовок поля</label>
            <input
              value={field.label || ''}
              onChange={e => onChange('label', e.target.value)}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Источник значения</label>
            <select value={field.source_type || 'crm'} onChange={e => onChange('source_type', e.target.value)} style={inputStyle}>
              {Object.entries(SOURCE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>

          {field.source_type === 'crm' && (
            <>
              <div>
                <label style={labelStyle}>Объект CRM</label>
                <select value={field.entity_type || 'deal'} onChange={e => onChange('entity_type', e.target.value)} style={inputStyle}>
                  {Object.entries(ENTITY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Поле из CRM</label>
                <select value={field.crm_field || ''} onChange={e => onChange('crm_field', e.target.value)} style={inputStyle}>
                  <option value="">— не выбрано —</option>
                  {crmFields.map(f => (
                    <option key={f.id} value={f.id}>{f.label} ({f.id})</option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>
              {field.source_type === 'manual' || field.source_type === 'static'
                ? 'Значение'
                : 'Значение по умолчанию (если CRM поле пусто)'}
            </label>
            <input
              value={field.default_value || ''}
              onChange={e => onChange('default_value', e.target.value)}
              placeholder="Значение..."
              style={inputStyle}
            />
          </div>
        </div>
      )}
    </div>
  );
}

const labelStyle = {
  display: 'block',
  fontSize: '0.75rem',
  fontWeight: 500,
  marginBottom: 3,
  color: 'var(--text-secondary)'
};

const inputStyle = {
  width: '100%',
  padding: '6px 8px',
  border: '1px solid var(--border-strong)',
  borderRadius: 5,
  fontSize: '0.8rem',
  background: '#fff',
  color: 'var(--text)',
  outline: 'none'
};
