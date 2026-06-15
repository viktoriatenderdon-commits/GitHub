import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileDown, Trash2, Download, Calendar, Briefcase, User, Building2, Search } from 'lucide-react';
import { documentsApi } from '../api/index.js';
import { useAsync } from '../hooks/useData.js';
import { showToast } from '../components/Toast.jsx';

const ENTITY_ICONS = { deal: Briefcase, contact: User, company: Building2 };
const ENTITY_LABELS = { deal: 'Сделка', contact: 'Контакт', company: 'Компания' };

function formatDate(str) {
  if (!str) return '';
  return new Date(str).toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

export default function DocumentsPage() {
  const [search, setSearch] = useState('');
  const { data, loading, refetch } = useAsync(() => documentsApi.list());

  const docs = (data?.data || []).filter(d =>
    !search ||
    d.template_name?.toLowerCase().includes(search.toLowerCase()) ||
    d.entity_title?.toLowerCase().includes(search.toLowerCase())
  );

  const handleDownload = async (id, templateName, entityTitle) => {
    try {
      const resp = await documentsApi.download(id);
      const blob = await resp.blob();
      const contentDisp = resp.headers?.get('Content-Disposition') || '';
      const nameMatch = contentDisp.match(/filename\*=UTF-8''(.+)/);
      const filename = nameMatch ? decodeURIComponent(nameMatch[1]) : `${templateName}_${entityTitle}.docx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Удалить документ?')) return;
    try {
      await documentsApi.delete(id);
      showToast('Документ удалён', 'info');
      refetch();
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  return (
    <div style={{ padding: '24px 28px', maxWidth: 900 }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: 4 }}>История документов</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
          Ранее сгенерированные документы
        </p>
      </div>

      <div style={{ marginBottom: 20 }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          background: '#fff', border: '1px solid var(--border-strong)',
          borderRadius: 8, padding: '7px 12px', maxWidth: 320
        }}>
          <Search size={15} color="var(--text-muted)" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Поиск документов..."
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: '0.875rem', background: 'transparent' }}
          />
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[1,2,3,4].map(i => <div key={i} style={{ height: 64, borderRadius: 8 }} className="skeleton" />)}
        </div>
      ) : docs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
          <FileDown size={48} style={{ margin: '0 auto 16px', opacity: 0.3 }} />
          <div style={{ fontSize: '1rem', fontWeight: 500, marginBottom: 6 }}>
            {search ? 'Документы не найдены' : 'Нет сгенерированных документов'}
          </div>
          <div style={{ fontSize: '0.875rem', marginBottom: 20 }}>
            {!search && 'Перейдите к шаблону и сгенерируйте первый документ'}
          </div>
          {!search && <Link to="/" style={{ color: 'var(--primary)', fontSize: '0.875rem' }}>Открыть шаблоны →</Link>}
        </div>
      ) : (
        <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid var(--border)' }}>
                <th style={{ ...thStyle, width: 32 }}></th>
                <th style={thStyle}>Шаблон</th>
                <th style={thStyle}>Объект CRM</th>
                <th style={thStyle}>Дата создания</th>
                <th style={{ ...thStyle, width: 80 }}></th>
              </tr>
            </thead>
            <tbody>
              {docs.map((doc, i) => {
                const EntityIcon = ENTITY_ICONS[doc.entity_type] || FileDown;
                return (
                  <tr key={doc.id} style={{ borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <span style={{ fontSize: '1.1rem' }}>
                        {{ docx: '📄', doc: '📄', xlsx: '📊', xls: '📊', pdf: '📕' }[doc.original_file_type] || '📄'}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <Link to={`/templates/${doc.template_id}`} style={{ fontWeight: 500, color: 'var(--text)', textDecoration: 'none' }}
                        onMouseEnter={e => e.currentTarget.style.color = 'var(--primary)'}
                        onMouseLeave={e => e.currentTarget.style.color = 'var(--text)'}
                      >
                        {doc.template_name}
                      </Link>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      {doc.entity_type ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <EntityIcon size={13} color="var(--text-secondary)" />
                          <span style={{ color: 'var(--text-secondary)' }}>
                            {ENTITY_LABELS[doc.entity_type] || doc.entity_type}
                            {doc.entity_title && `: ${doc.entity_title}`}
                            {doc.entity_id && <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}> #{doc.entity_id}</span>}
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: '10px 12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Calendar size={12} />
                        {formatDate(doc.created_at)}
                      </div>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                        <button
                          onClick={() => handleDownload(doc.id, doc.template_name, doc.entity_title)}
                          style={{ color: 'var(--text-muted)', padding: 4, borderRadius: 4 }}
                          title="Скачать"
                          onMouseEnter={e => e.currentTarget.style.color = 'var(--primary)'}
                          onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
                        >
                          <Download size={14} />
                        </button>
                        <button
                          onClick={() => handleDelete(doc.id)}
                          style={{ color: 'var(--text-muted)', padding: 4, borderRadius: 4 }}
                          title="Удалить"
                          onMouseEnter={e => e.currentTarget.style.color = 'var(--danger)'}
                          onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const thStyle = {
  padding: '10px 12px',
  textAlign: 'left',
  fontWeight: 600,
  fontSize: '0.8rem',
  color: 'var(--text-secondary)'
};
