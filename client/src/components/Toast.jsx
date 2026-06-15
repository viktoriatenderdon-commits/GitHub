import { useState, useCallback, useEffect } from 'react';
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react';

let toastFn = null;

export function showToast(message, type = 'info') {
  if (toastFn) toastFn(message, type);
}

export default function ToastContainer() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    toastFn = (message, type) => {
      const id = Date.now();
      setToasts(prev => [...prev, { id, message, type }]);
      setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
    };
    return () => { toastFn = null; };
  }, []);

  if (!toasts.length) return null;

  return (
    <div style={{
      position: 'fixed', top: 16, right: 16, zIndex: 9999,
      display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 360
    }}>
      {toasts.map(toast => (
        <Toast key={toast.id} {...toast} onClose={() => setToasts(prev => prev.filter(t => t.id !== toast.id))} />
      ))}
    </div>
  );
}

function Toast({ message, type, onClose }) {
  const icons = { success: CheckCircle, error: AlertCircle, info: Info, warning: AlertCircle };
  const colors = {
    success: { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d', icon: '#22c55e' },
    error: { bg: '#fef2f2', border: '#fecaca', text: '#dc2626', icon: '#ef4444' },
    info: { bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8', icon: '#3b82f6' },
    warning: { bg: '#fffbeb', border: '#fde68a', text: '#d97706', icon: '#f59e0b' }
  };
  const Icon = icons[type] || Info;
  const c = colors[type] || colors.info;

  return (
    <div style={{
      background: c.bg, border: `1px solid ${c.border}`, borderRadius: 8,
      padding: '10px 12px', display: 'flex', alignItems: 'flex-start', gap: 8,
      boxShadow: 'var(--shadow-md)', animation: 'fadeIn 0.2s ease-out',
      color: c.text, fontSize: '0.875rem'
    }}>
      <Icon size={16} color={c.icon} style={{ flexShrink: 0, marginTop: 1 }} />
      <span style={{ flex: 1, lineHeight: 1.4 }}>{message}</span>
      <button onClick={onClose} style={{ color: c.icon, flexShrink: 0 }}>
        <X size={14} />
      </button>
    </div>
  );
}
