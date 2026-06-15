import { useState, useEffect, useRef } from 'react';
import { Search, User, Building2, Briefcase, ChevronDown, X } from 'lucide-react';
import { crmApi } from '../api/index.js';
import { useDebounce } from '../hooks/useData.js';

const ENTITY_ICONS = {
  deal: Briefcase,
  contact: User,
  company: Building2
};

const ENTITY_LABELS = {
  deal: 'Сделка',
  contact: 'Контакт',
  company: 'Компания'
};

export default function EntitySelector({ entityType, value, onChange, placeholder }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const debouncedQuery = useDebounce(query, 350);
  const ref = useRef();

  useEffect(() => {
    const handler = e => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    crmApi.search(entityType, debouncedQuery)
      .then(r => setResults(r.data || []))
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  }, [debouncedQuery, open, entityType]);

  const select = (item) => {
    setSelected(item);
    onChange(item);
    setOpen(false);
    setQuery('');
  };

  const clear = () => {
    setSelected(null);
    onChange(null);
  };

  const Icon = ENTITY_ICONS[entityType] || Briefcase;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 8,
          border: `1px solid ${open ? 'var(--primary)' : 'var(--border-strong)'}`,
          borderRadius: 6,
          padding: '7px 10px',
          cursor: 'pointer',
          background: '#fff',
          transition: 'border-color 0.15s'
        }}
      >
        <Icon size={14} color="var(--text-secondary)" />
        <span style={{
          flex: 1, fontSize: '0.875rem',
          color: selected ? 'var(--text)' : 'var(--text-muted)'
        }}>
          {selected ? selected.title : (placeholder || `Выберите ${ENTITY_LABELS[entityType]?.toLowerCase()}`)}
        </span>
        {selected ? (
          <button onClick={e => { e.stopPropagation(); clear(); }} style={{ color: 'var(--text-muted)' }}>
            <X size={14} />
          </button>
        ) : (
          <ChevronDown size={14} color="var(--text-muted)" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
        )}
      </div>

      {open && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 100,
          background: '#fff', border: '1px solid var(--border)',
          borderRadius: 8, boxShadow: 'var(--shadow-lg)',
          marginTop: 4, overflow: 'hidden'
        }}>
          <div style={{
            padding: '8px 10px',
            borderBottom: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', gap: 6
          }}>
            <Search size={13} color="var(--text-muted)" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={`Поиск ${ENTITY_LABELS[entityType]?.toLowerCase()}...`}
              style={{
                flex: 1, border: 'none', outline: 'none',
                fontSize: '0.8rem', background: 'transparent', color: 'var(--text)'
              }}
            />
          </div>

          <div style={{ maxHeight: 200, overflowY: 'auto' }}>
            {loading ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                Загрузка...
              </div>
            ) : results.length === 0 ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                {query ? 'Ничего не найдено' : `Нет доступных ${ENTITY_LABELS[entityType]?.toLowerCase()}`}
              </div>
            ) : (
              results.map(item => (
                <div
                  key={item.id}
                  onClick={() => select(item)}
                  style={{
                    padding: '8px 12px',
                    cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: 8,
                    transition: 'background 0.1s'
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <Icon size={13} color="var(--text-secondary)" />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.title}
                    </div>
                    {item.subtitle && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{item.subtitle}</div>
                    )}
                  </div>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: 'auto', flexShrink: 0 }}>#{item.id}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
