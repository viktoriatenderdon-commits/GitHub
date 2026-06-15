import { useState, useRef } from 'react';
import { Upload, FileText, X } from 'lucide-react';
import Button from './Button.jsx';

const FILE_TYPES = {
  '.docx': 'Word (.docx)',
  '.doc': 'Word (.doc)',
  '.xlsx': 'Excel (.xlsx)',
  '.xls': 'Excel (.xls)',
  '.pdf': 'PDF'
};

const FILE_ICONS = {
  docx: '📄',
  doc: '📄',
  xlsx: '📊',
  xls: '📊',
  pdf: '📕'
};

export default function FileUploader({ onUpload, loading }) {
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [entityType, setEntityType] = useState('deal');
  const fileRef = useRef();

  const handleFile = (f) => {
    if (!f) return;
    setFile(f);
    setName(f.name.replace(/\.[^.]+$/, ''));
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) return;

    const fd = new FormData();
    fd.append('file', file);
    fd.append('name', name || file.name);
    fd.append('description', description);
    fd.append('entity_type', entityType);
    await onUpload(fd);
  };

  const ext = file ? '.' + file.name.split('.').pop().toLowerCase() : '';
  const fileType = file ? file.name.split('.').pop().toLowerCase() : '';

  return (
    <form onSubmit={handleSubmit}>
      {!file ? (
        <div
          onClick={() => fileRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          style={{
            border: `2px dashed ${dragging ? 'var(--primary)' : 'var(--border-strong)'}`,
            borderRadius: 10,
            padding: '32px 20px',
            textAlign: 'center',
            cursor: 'pointer',
            background: dragging ? 'var(--primary-light)' : '#fafafa',
            transition: 'all 0.15s'
          }}
        >
          <Upload size={32} color={dragging ? 'var(--primary)' : 'var(--text-muted)'} style={{ margin: '0 auto 12px' }} />
          <div style={{ fontWeight: 500, marginBottom: 6 }}>
            Перетащите файл или нажмите для выбора
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
            {Object.values(FILE_TYPES).join(', ')}
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: 4 }}>
            Максимум 50 МБ
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".docx,.doc,.xlsx,.xls,.pdf"
            style={{ display: 'none' }}
            onChange={e => handleFile(e.target.files[0])}
          />
        </div>
      ) : (
        <div style={{
          border: '1px solid var(--border)',
          borderRadius: 8,
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          background: '#f8fafc',
          marginBottom: 16
        }}>
          <span style={{ fontSize: '1.5rem' }}>{FILE_ICONS[fileType] || '📄'}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 500, fontSize: '0.875rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file.name}</div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
              {FILE_TYPES[ext] || ext} · {(file.size / 1024).toFixed(1)} КБ
            </div>
          </div>
          <button type="button" onClick={() => setFile(null)} style={{ color: 'var(--text-muted)' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {file && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, marginBottom: 4, color: 'var(--text-secondary)' }}>
              Название шаблона *
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Например: Договор поставки"
              required
              style={inputStyle}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, marginBottom: 4, color: 'var(--text-secondary)' }}>
              Описание
            </label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Краткое описание шаблона..."
              rows={2}
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, marginBottom: 4, color: 'var(--text-secondary)' }}>
              Тип объекта CRM
            </label>
            <select value={entityType} onChange={e => setEntityType(e.target.value)} style={inputStyle}>
              <option value="deal">Сделки</option>
              <option value="contact">Контакты</option>
              <option value="company">Компании</option>
            </select>
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
            <Button type="button" variant="secondary" onClick={() => setFile(null)}>
              Отмена
            </Button>
            <Button type="submit" loading={loading} icon={Upload}>
              Загрузить шаблон
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}

const inputStyle = {
  width: '100%',
  padding: '8px 10px',
  border: '1px solid var(--border-strong)',
  borderRadius: 6,
  fontSize: '0.875rem',
  outline: 'none',
  background: '#fff',
  color: 'var(--text)'
};
