import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, FileText, Trash2, Download, Calendar, Tag, Edit3, Search } from 'lucide-react';
import Button from '../components/Button.jsx';
import Modal from '../components/Modal.jsx';
import FileUploader from '../components/FileUploader.jsx';
import { templatesApi } from '../api/index.js';
import { useAsync } from '../hooks/useData.js';
import { showToast } from '../components/Toast.jsx';
import SetupWizard from '../components/SetupWizard.jsx';

const FILE_ICONS = {
  docx: '📄',
  doc: '📄',
  xlsx: '📊',
  xls: '📊',
  pdf: '📕'
};

const ENTITY_LABELS = {
  deal: 'Сделки',
  contact: 'Контакты',
  company: 'Компании'
};

const ENTITY_COLORS = {
  deal: { bg: '#dbeafe', color: '#1d4ed8' },
  contact: { bg: '#dcfce7', color: '#15803d' },
  company: { bg: '#fef3c7', color: '#d97706' }
};

function formatBytes(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return bytes + ' Б';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' КБ';
  return (bytes / 1024 / 1024).toFixed(1) + ' МБ';
}

function formatDate(str) {
  if (!str) return '';
  return new Date(str).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function HomePage() {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState('');
  const { data, loading, refetch } = useAsync(() => templatesApi.list());

  const templates = (data?.data || []).filter(t =>
    !search || t.name.toLowerCase().includes(search.toLowerCase()) || t.description?.toLowerCase().includes(search.toLowerCase())
  );

  const handleUpload = async (formData) => {
    setUploading(true);
    try {
      const resp = await templatesApi.upload(formData);
      showToast(`Шаблон загружен. Найдено полей: ${resp.data?.placeholdersFound || 0}`, 'success');
      setUploadOpen(false);
      refetch();
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id, name, e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm(`Удалить шаблон «${name}»?`)) return;
    try {
      await templatesApi.delete(id);
      showToast('Шаблон удалён', 'info');
      refetch();
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  const handleDownload = async (id, name, e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const resp = await templatesApi.download(id);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  return (
    <div style={{ padding: '24px 28px', maxWidth: 1100 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: 4 }}>Шаблоны документов</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            Загружайте шаблоны и привязывайте поля из CRM Битрикс24
          </p>
        </div>
        <Button icon={Plus} onClick={() => setUploadOpen(true)}>
          Новый шаблон
        </Button>
      </div>

      <SetupWizard />

      <div style={{ marginBottom: 20 }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          background: '#fff',
          border: '1px solid var(--border-strong)',
          borderRadius: 8,
          padding: '7px 12px',
          maxWidth: 320
        }}>
          <Search size={15} color="var(--text-muted)" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Поиск шаблонов..."
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: '0.875rem', background: 'transparent' }}
          />
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {[1,2,3].map(i => (
            <div key={i} style={{ height: 160, borderRadius: 10, background: 'var(--border)' }} className="skeleton" />
          ))}
        </div>
      ) : templates.length === 0 ? (
        <div style={{
          textAlign: 'center',
          padding: '60px 20px',
          color: 'var(--text-muted)'
        }}>
          <FileText size={48} style={{ margin: '0 auto 16px', opacity: 0.3 }} />
          <div style={{ fontSize: '1rem', fontWeight: 500, marginBottom: 8 }}>
            {search ? 'Шаблоны не найдены' : 'Нет шаблонов'}
          </div>
          <div style={{ fontSize: '0.875rem', marginBottom: 20 }}>
            {search ? 'Попробуйте другой запрос' : 'Загрузите первый шаблон документа в формате DOCX, XLSX или PDF'}
          </div>
          {!search && (
            <Button icon={Plus} onClick={() => setUploadOpen(true)}>
              Загрузить шаблон
            </Button>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {templates.map(template => (
            <Link
              key={template.id}
              to={`/templates/${template.id}`}
              style={{ textDecoration: 'none' }}
            >
              <div style={{
                background: '#fff',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: '16px',
                cursor: 'pointer',
                transition: 'all 0.15s',
                boxShadow: 'var(--shadow-sm)'
              }}
              onMouseEnter={e => {
                e.currentTarget.style.boxShadow = 'var(--shadow-md)';
                e.currentTarget.style.borderColor = 'var(--primary)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.boxShadow = 'var(--shadow-sm)';
                e.currentTarget.style.borderColor = 'var(--border)';
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <div style={{
                    width: 40, height: 40,
                    background: '#f1f5f9',
                    borderRadius: 8,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '1.3rem',
                    flexShrink: 0
                  }}>
                    {FILE_ICONS[template.file_type] || '📄'}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text)' }}>
                      {template.name}
                    </div>
                    {template.description && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {template.description}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                  <span style={{
                    padding: '2px 6px',
                    background: '#f1f5f9',
                    borderRadius: 4,
                    fontSize: '0.72rem',
                    color: 'var(--text-secondary)',
                    fontWeight: 500
                  }}>
                    {template.file_type?.toUpperCase()}
                  </span>
                  <span style={{
                    padding: '2px 6px',
                    borderRadius: 4,
                    fontSize: '0.72rem',
                    fontWeight: 500,
                    background: ENTITY_COLORS[template.entity_type]?.bg || '#f1f5f9',
                    color: ENTITY_COLORS[template.entity_type]?.color || 'var(--text-secondary)'
                  }}>
                    {ENTITY_LABELS[template.entity_type] || template.entity_type}
                  </span>
                  {template.file_size > 0 && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {formatBytes(template.file_size)}
                    </span>
                  )}
                </div>

                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: 12,
                  paddingTop: 10,
                  borderTop: '1px solid var(--border)'
                }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 3 }}>
                    <Calendar size={10} />
                    {formatDate(template.created_at)}
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      onClick={e => handleDownload(template.id, template.original_name, e)}
                      style={{ color: 'var(--text-muted)', padding: 4, borderRadius: 4 }}
                      title="Скачать шаблон"
                      onMouseEnter={e => e.currentTarget.style.color = 'var(--primary)'}
                      onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
                    >
                      <Download size={14} />
                    </button>
                    <button
                      onClick={e => handleDelete(template.id, template.name, e)}
                      style={{ color: 'var(--text-muted)', padding: 4, borderRadius: 4 }}
                      title="Удалить шаблон"
                      onMouseEnter={e => e.currentTarget.style.color = 'var(--danger)'}
                      onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <Modal isOpen={uploadOpen} onClose={() => setUploadOpen(false)} title="Загрузить шаблон" width={500}>
        <FileUploader onUpload={handleUpload} loading={uploading} />
      </Modal>
    </div>
  );
}
