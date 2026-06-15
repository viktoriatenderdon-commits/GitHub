import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft, Download, RefreshCw, FileDown, Edit3, Save,
  Tag, Eye, FileText, Settings, ChevronRight
} from 'lucide-react';
import Button from '../components/Button.jsx';
import FieldMapper from '../components/FieldMapper.jsx';
import DocumentGenerator from '../components/DocumentGenerator.jsx';
import { templatesApi } from '../api/index.js';
import { useAsync } from '../hooks/useData.js';
import { showToast } from '../components/Toast.jsx';

const TABS = [
  { id: 'generate', label: 'Генерация', icon: FileDown },
  { id: 'fields', label: 'Поля', icon: Tag },
  { id: 'preview', label: 'Предпросмотр', icon: Eye },
  { id: 'settings', label: 'Настройки', icon: Settings }
];

export default function TemplatePage() {
  const { id } = useParams();
  const [activeTab, setActiveTab] = useState('generate');
  const [rescanning, setRescanning] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameVal, setNameVal] = useState('');
  const [savingName, setSavingName] = useState(false);

  // Parse placement context from URL params
  const params = new URLSearchParams(window.location.search);
  const placement = params.get('placement');
  const placementOptions = params.get('placement_options');
  let preselectedEntityId = null;
  let preselectedEntityType = null;

  if (placementOptions) {
    try {
      const po = JSON.parse(decodeURIComponent(placementOptions));
      preselectedEntityId = po.ID;
      if (placement?.includes('DEAL')) preselectedEntityType = 'deal';
      else if (placement?.includes('CONTACT')) preselectedEntityType = 'contact';
      else if (placement?.includes('COMPANY')) preselectedEntityType = 'company';
    } catch (e) { /* ignore */ }
  }

  const { data, loading, error, refetch } = useAsync(() => templatesApi.get(id), [id]);
  const template = data?.data?.template;
  const fields = data?.data?.fields || [];

  const handleRescan = async () => {
    setRescanning(true);
    try {
      const resp = await templatesApi.rescan(id);
      showToast(`Пересканировано. Добавлено новых полей: ${resp.data?.newPlaceholders}`, 'success');
      refetch();
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setRescanning(false);
    }
  };

  const handleDownload = async () => {
    try {
      const resp = await templatesApi.download(id);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = template?.original_name || 'template';
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  const startEditName = () => {
    setNameVal(template?.name || '');
    setEditingName(true);
  };

  const saveName = async () => {
    if (!nameVal.trim()) return;
    setSavingName(true);
    try {
      await templatesApi.update(id, { name: nameVal.trim() });
      showToast('Название обновлено', 'success');
      setEditingName(false);
      refetch();
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setSavingName(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '24px 28px' }}>
        <div style={{ height: 28, width: 200, marginBottom: 24, borderRadius: 6 }} className="skeleton" />
        <div style={{ height: 100, borderRadius: 10, marginBottom: 20 }} className="skeleton" />
        <div style={{ height: 400, borderRadius: 10 }} className="skeleton" />
      </div>
    );
  }

  if (error || !template) {
    return (
      <div style={{ padding: '24px 28px', textAlign: 'center', color: 'var(--text-muted)', marginTop: 80 }}>
        <div style={{ fontSize: '1rem', marginBottom: 8 }}>Шаблон не найден</div>
        <Link to="/">← Вернуться к шаблонам</Link>
      </div>
    );
  }

  return (
    <div style={{ padding: '24px 28px', maxWidth: 920 }}>
      {/* Breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 20, fontSize: '0.8rem' }}>
        <Link to="/" style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}>
          <ArrowLeft size={13} />
          Шаблоны
        </Link>
        <ChevronRight size={12} color="var(--text-muted)" />
        <span style={{ color: 'var(--text)' }}>{template.name}</span>
      </div>

      {/* Header */}
      <div style={{
        background: '#fff',
        border: '1px solid var(--border)',
        borderRadius: 12,
        padding: '20px 24px',
        marginBottom: 20,
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
          <div style={{
            width: 48, height: 48,
            background: '#f1f5f9',
            borderRadius: 10,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '1.5rem', flexShrink: 0
          }}>
            {{ docx: '📄', doc: '📄', xlsx: '📊', xls: '📊', pdf: '📕' }[template.file_type] || '📄'}
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            {editingName ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                <input
                  autoFocus
                  value={nameVal}
                  onChange={e => setNameVal(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') saveName(); if (e.key === 'Escape') setEditingName(false); }}
                  style={{
                    fontSize: '1.1rem', fontWeight: 600,
                    border: '1px solid var(--primary)',
                    borderRadius: 6, padding: '4px 8px',
                    outline: 'none', flex: 1
                  }}
                />
                <Button size="sm" loading={savingName} icon={Save} onClick={saveName}>Сохранить</Button>
                <Button size="sm" variant="secondary" onClick={() => setEditingName(false)}>Отмена</Button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <h1 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{template.name}</h1>
                <button onClick={startEditName} style={{ color: 'var(--text-muted)', padding: 2 }} title="Переименовать">
                  <Edit3 size={13} />
                </button>
              </div>
            )}
            {template.description && (
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
                {template.description}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', background: '#f1f5f9', color: 'var(--text-secondary)', padding: '2px 7px', borderRadius: 4, fontWeight: 500 }}>
                {template.file_type?.toUpperCase()}
              </span>
              <span style={{ fontSize: '0.75rem', background: '#dbeafe', color: '#1d4ed8', padding: '2px 7px', borderRadius: 4, fontWeight: 500 }}>
                {{ deal: 'Сделки', contact: 'Контакты', company: 'Компании' }[template.entity_type] || template.entity_type}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Полей: {fields.length}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            <Button size="sm" variant="secondary" icon={Download} onClick={handleDownload} title="Скачать оригинал">
              Оригинал
            </Button>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={handleRescan} loading={rescanning} title="Пересканировать плейсхолдеры">
              Обновить поля
            </Button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{
        background: '#fff',
        border: '1px solid var(--border)',
        borderRadius: 12,
        overflow: 'hidden',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{
          display: 'flex',
          borderBottom: '1px solid var(--border)',
          padding: '0 16px'
        }}>
          {TABS.map(({ id: tabId, label, icon: Icon }) => (
            <button
              key={tabId}
              onClick={() => setActiveTab(tabId)}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '12px 14px',
                fontSize: '0.85rem',
                fontWeight: activeTab === tabId ? 600 : 400,
                color: activeTab === tabId ? 'var(--primary)' : 'var(--text-secondary)',
                borderBottom: `2px solid ${activeTab === tabId ? 'var(--primary)' : 'transparent'}`,
                marginBottom: -1,
                transition: 'all 0.15s',
                whiteSpace: 'nowrap'
              }}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>

        <div style={{ padding: '20px 24px' }}>
          {activeTab === 'generate' && (
            <DocumentGenerator
              template={template}
              fields={fields}
              preselectedEntityType={preselectedEntityType}
              preselectedEntityId={preselectedEntityId}
            />
          )}

          {activeTab === 'fields' && (
            <FieldMapper
              templateId={id}
              entityType={template.entity_type}
              initialFields={fields}
            />
          )}

          {activeTab === 'preview' && (
            <PreviewTab template={template} />
          )}

          {activeTab === 'settings' && (
            <SettingsTab template={template} onSaved={refetch} />
          )}
        </div>
      </div>
    </div>
  );
}

function PreviewTab({ template }) {
  const { data, loading } = useAsync(() => templatesApi.preview(template.id), [template.id]);

  if (loading) {
    return <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>Загрузка предпросмотра...</div>;
  }

  const preview = data?.data;

  if (!preview || preview.type === 'unsupported') {
    return (
      <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
        <Eye size={32} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
        <div>Предпросмотр недоступен для этого формата</div>
      </div>
    );
  }

  if (preview.type === 'html') {
    return (
      <div style={{
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: '20px',
        background: '#fff',
        maxHeight: 500,
        overflowY: 'auto',
        fontSize: '0.85rem',
        lineHeight: 1.6
      }}
      dangerouslySetInnerHTML={{ __html: preview.content }}
      />
    );
  }

  if (preview.type === 'xlsx') {
    return (
      <div>
        {(preview.sheets || []).map((sheet, si) => (
          <div key={si} style={{ marginBottom: 20 }}>
            <div style={{ fontWeight: 600, fontSize: '0.85rem', marginBottom: 8, color: 'var(--text-secondary)' }}>
              Лист: {sheet.name}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', fontSize: '0.78rem', minWidth: '100%' }}>
                <tbody>
                  {sheet.rows.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td key={ci} style={{
                          border: '1px solid var(--border)',
                          padding: '4px 8px',
                          background: cell.isPlaceholder ? '#dbeafe' : '#fff',
                          color: cell.isPlaceholder ? 'var(--primary)' : 'var(--text)',
                          fontFamily: cell.isPlaceholder ? 'monospace' : 'inherit',
                          whiteSpace: 'nowrap'
                        }}>
                          {cell.value || ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return null;
}

function SettingsTab({ template, onSaved }) {
  const [name, setName] = useState(template.name);
  const [description, setDescription] = useState(template.description || '');
  const [entityType, setEntityType] = useState(template.entity_type || 'deal');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await templatesApi.update(template.id, { name, description, entity_type: entityType });
      showToast('Настройки сохранены', 'success');
      onSaved();
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 460, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <label style={labelStyle}>Название шаблона</label>
        <input value={name} onChange={e => setName(e.target.value)} style={inputStyle} />
      </div>
      <div>
        <label style={labelStyle}>Описание</label>
        <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} style={{ ...inputStyle, resize: 'vertical' }} />
      </div>
      <div>
        <label style={labelStyle}>Основной тип объекта CRM</label>
        <select value={entityType} onChange={e => setEntityType(e.target.value)} style={inputStyle}>
          <option value="deal">Сделки</option>
          <option value="contact">Контакты</option>
          <option value="company">Компании</option>
        </select>
      </div>
      <div style={{ paddingTop: 4 }}>
        <Button loading={saving} icon={Save} onClick={handleSave}>Сохранить настройки</Button>
      </div>
    </div>
  );
}

const labelStyle = {
  display: 'block',
  fontSize: '0.8rem',
  fontWeight: 500,
  marginBottom: 5,
  color: 'var(--text-secondary)'
};

const inputStyle = {
  width: '100%',
  padding: '8px 10px',
  border: '1px solid var(--border-strong)',
  borderRadius: 6,
  fontSize: '0.875rem',
  background: '#fff',
  color: 'var(--text)',
  outline: 'none'
};
