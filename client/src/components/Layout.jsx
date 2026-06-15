import { Link, useLocation } from 'react-router-dom';
import { FileText, FolderOpen, History, Settings } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', icon: FolderOpen, label: 'Шаблоны' },
  { to: '/documents', icon: History, label: 'Документы' },
];

export default function Layout({ children }) {
  const location = useLocation();

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside style={{
        width: 220,
        background: 'var(--bg-sidebar)',
        color: 'var(--text-on-dark)',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        position: 'sticky',
        top: 0,
        height: '100vh',
        overflow: 'hidden'
      }}>
        <div style={{ padding: '20px 16px 16px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 32, height: 32,
              background: 'var(--primary)',
              borderRadius: 8,
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <FileText size={18} color="#fff" />
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem', lineHeight: 1.2 }}>Конструктор</div>
              <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.5)', lineHeight: 1.2 }}>документов</div>
            </div>
          </div>
        </div>

        <nav style={{ padding: '12px 8px', flex: 1 }}>
          {NAV_ITEMS.map(({ to, icon: Icon, label }) => {
            const isActive = to === '/'
              ? location.pathname === '/' || location.pathname.startsWith('/templates')
              : location.pathname.startsWith(to);
            return (
              <Link
                key={to}
                to={to}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 6,
                  color: isActive ? '#fff' : 'rgba(255,255,255,0.6)',
                  background: isActive ? 'rgba(255,255,255,0.12)' : 'transparent',
                  fontWeight: isActive ? 500 : 400,
                  fontSize: '0.9rem',
                  marginBottom: 2,
                  transition: 'all 0.15s'
                }}
              >
                <Icon size={16} />
                {label}
              </Link>
            );
          })}
        </nav>

        <div style={{
          padding: '12px 16px',
          borderTop: '1px solid rgba(255,255,255,0.1)',
          fontSize: '0.72rem',
          color: 'rgba(255,255,255,0.3)'
        }}>
          Б24 Документы v1.0
        </div>
      </aside>

      <main style={{ flex: 1, overflow: 'auto', minHeight: '100vh' }}>
        {children}
      </main>
    </div>
  );
}
