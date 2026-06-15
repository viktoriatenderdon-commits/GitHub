import { useState } from 'react';
import { FileDown, Eye, Loader2, CheckCircle, AlertTriangle } from 'lucide-react';
import Button from './Button.jsx';
import EntitySelector from './EntitySelector.jsx';
import { documentsApi } from '../api/index.js';
import { showToast } from './Toast.jsx';

export default function DocumentGenerator({ template, fields, preselectedEntityType, preselectedEntityId }) {
  const [entityType, setEntityType] = useState(preselectedEntityType || template?.entity_type || 'deal');
  const [selectedEntity, setSelectedEntity] = useState(null);
  const [manualValues, setManualValues] = useState({});
  const [generating, setGenerating] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [showPreview, setShowPreview] = useState(false);

  const manualFields = (fields || []).filter(f => f.source_type === 'manual' || f.source_type === 'static');

  const handlePreview = async () => {
    setPreviewing(true);
    setShowPreview(true);
    try {
      const resp = await documentsApi.preview({
        template_id: template.id,
        entity_type: entityType,
        entity_id: selectedEntity?.id || preselectedEntityId
      });
      setPreviewData(resp.data);
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setPreviewing(false);
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const resp = await documentsApi.generate({
        template_id: template.id,
        entity_type: entityType,
        entity_id: selectedEntity?.id || preselectedEntityId,
        manual_values: manualValues
      });

      // resp is a Response object with binary data
      const blob = await resp.blob();
      const docId = resp.headers?.get('X-Document-Id');
      const contentDisp = resp.headers?.get('Content-Disposition') || '';
      const nameMatch = contentDisp.match(/filename\*=UTF-8''(.+)/);
      const filename = nameMatch ? decodeURIComponent(nameMatch[1]) : `${template.name}.${template.file_type}`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);

      showToast('Документ сгенерирован и скачан', 'success');
    } catch (e) {
      showToast(`Ошибка генерации: ${e.message}`, 'error');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <label style={labelStyle}>Тип объекта CRM</label>
        <div style={{ display: 'flex', gap: 8 }}>
          {['deal', 'contact', 'company'].map(type => (
            <button
              key={type}
              onClick={() => { setEntityType(type); setSelectedEntity(null); }}
              style={{
                padding: '5px 12px',
                borderRadius: 20,
                border: '1px solid',
                fontSize: '0.8rem',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'all 0.15s',
                borderColor: entityType === type ? 'var(--primary)' : 'var(--border)',
                background: entityType === type ? 'var(--primary)' : '#fff',
                color: entityType === type ? '#fff' : 'var(--text-secondary)'
              }}
            >
              {{ deal: 'Сделка', contact: 'Контакт', company: 'Компания' }[type]}
            </button>
          ))}
        </div>
      </div>

      {!preselectedEntityId && (
        <div style={{ marginBottom: 16 }}>
          <label style={labelStyle}>Выберите объект CRM</label>
          <EntitySelector
            entityType={entityType}
            value={selectedEntity}
            onChange={setSelectedEntity}
          />
        </div>
      )}

      {preselectedEntityId && (
        <div style={{
          padding: '8px 12px',
          background: 'var(--primary-light)',
          borderRadius: 6,
          fontSize: '0.8rem',
          color: 'var(--primary)',
          marginBottom: 16,
          display: 'flex',
          alignItems: 'center',
          gap: 6
        }}>
          <CheckCircle size={13} />
          Контекст из Битрикс24: {preselectedEntityType} #{preselectedEntityId}
        </div>
      )}

      {manualFields.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <label style={{ ...labelStyle, marginBottom: 8 }}>Значения полей (ручной ввод)</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {manualFields.map(field => (
              <div key={field.id}>
                <label style={{ ...labelStyle, marginBottom: 3, color: 'var(--text-secondary)' }}>
                  {field.label || field.placeholder}
                  {' '}
                  <code style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {'{' + field.placeholder + '}'}
                  </code>
                </label>
                <input
                  value={manualValues[field.placeholder] || field.default_value || ''}
                  onChange={e => setManualValues(p => ({ ...p, [field.placeholder]: e.target.value }))}
                  placeholder={field.default_value || 'Введите значение...'}
                  style={inputStyle}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button variant="secondary" icon={Eye} onClick={handlePreview} loading={previewing}>
          Предпросмотр полей
        </Button>
        <Button icon={FileDown} onClick={handleGenerate} loading={generating}>
          Сгенерировать и скачать
        </Button>
      </div>

      {showPreview && (
        <div style={{
          marginTop: 16,
          border: '1px solid var(--border)',
          borderRadius: 8,
          overflow: 'hidden'
        }}>
          <div style={{
            padding: '10px 14px',
            background: '#f8fafc',
            borderBottom: '1px solid var(--border)',
            fontWeight: 500,
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}>
            <Eye size={14} />
            Предпросмотр подстановки полей
          </div>
          {previewing ? (
            <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Loader2 size={20} className="animate-spin" style={{ margin: '0 auto' }} />
            </div>
          ) : previewData ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9' }}>
                    <th style={thStyle}>Плейсхолдер</th>
                    <th style={thStyle}>Заголовок</th>
                    <th style={thStyle}>Значение</th>
                    <th style={thStyle}>Источник</th>
                  </tr>
                </thead>
                <tbody>
                  {previewData.map((row, i) => (
                    <tr key={i} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={tdStyle}>
                        <code style={{ fontFamily: 'monospace', color: 'var(--primary)' }}>
                          {'{' + row.placeholder + '}'}
                        </code>
                      </td>
                      <td style={tdStyle}>{row.label}</td>
                      <td style={{ ...tdStyle, color: row.value ? 'var(--text)' : 'var(--text-muted)', fontStyle: row.value ? 'normal' : 'italic' }}>
                        {row.value || '(пусто)'}
                      </td>
                      <td style={tdStyle}>
                        <span style={{
                          padding: '2px 6px',
                          borderRadius: 4,
                          fontSize: '0.72rem',
                          background: row.source === 'crm' ? 'var(--primary-light)' : row.source === 'manual' ? 'var(--warning-light)' : '#f1f5f9',
                          color: row.source === 'crm' ? 'var(--primary)' : row.source === 'manual' ? 'var(--warning)' : 'var(--text-muted)'
                        }}>
                          {row.source === 'crm' ? 'CRM' : row.source === 'manual' ? 'Вручную' : 'Нет данных'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

const labelStyle = {
  display: 'block',
  fontSize: '0.8rem',
  fontWeight: 500,
  marginBottom: 6,
  color: 'var(--text-secondary)'
};

const inputStyle = {
  width: '100%',
  padding: '7px 10px',
  border: '1px solid var(--border-strong)',
  borderRadius: 6,
  fontSize: '0.875rem',
  background: '#fff',
  color: 'var(--text)',
  outline: 'none'
};

const thStyle = {
  padding: '8px 12px',
  textAlign: 'left',
  fontWeight: 500,
  color: 'var(--text-secondary)'
};

const tdStyle = {
  padding: '8px 12px'
};
