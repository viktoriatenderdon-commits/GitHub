import { useState, useEffect } from 'react';
import { Settings, CheckCircle, AlertCircle, ExternalLink, RefreshCw, Zap } from 'lucide-react';
import Button from './Button.jsx';
import { showToast } from './Toast.jsx';

export default function SetupWizard() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [binding, setBinding] = useState(false);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('setup_dismissed') === '1');

  // Check setup on load
  useEffect(() => {
    checkSetup();
    
    // Check for setup completion from OAuth callback
    const params = new URLSearchParams(window.location.search);
    if (params.get('setup_complete')) {
      showToast('Настройка завершена! Приложение добавлено в Битрикс24.', 'success');
      window.history.replaceState({}, '', window.location.pathname);
      checkSetup();
    }
    if (params.get('setup_error')) {
      showToast(`Ошибка настройки: ${params.get('setup_error')}`, 'error');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const checkSetup = async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/setup/status');
      const data = await resp.json();
      setStatus(data.data);
    } catch (e) {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const openOAuth = async () => {
    try {
      const resp = await fetch('/api/setup/oauth-url');
      const data = await resp.json();
      if (data.data?.authorizeUrl) {
        window.open(data.data.authorizeUrl, '_blank', 'width=700,height=600');
        showToast('Авторизуйтесь и вернитесь на эту страницу', 'info');
      }
    } catch (e) {
      showToast('Ошибка: ' + e.message, 'error');
    }
  };

  const bindPlacements = async () => {
    setBinding(true);
    try {
      const resp = await fetch('/api/setup/bind-placements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appUrl: window.location.origin })
      });
      const data = await resp.json();
      if (data.data?.successCount > 0) {
        showToast(`Привязано ${data.data.successCount} из ${data.data.total} размещений`, 'success');
        await checkSetup();
      } else {
        showToast('Не удалось привязать размещения. Попробуйте OAuth-авторизацию.', 'warning');
      }
    } catch (e) {
      showToast('Ошибка: ' + e.message, 'error');
    } finally {
      setBinding(false);
    }
  };

  const dismiss = () => {
    setDismissed(true);
    localStorage.setItem('setup_dismissed', '1');
  };

  if (loading || dismissed || status?.allPlacementsBound) return null;

  return (
    <div style={{
      background: 'linear-gradient(135deg, #1e3a8a, #1d4ed8)',
      borderRadius: 10,
      padding: '16px 20px',
      marginBottom: 24,
      color: '#fff',
      display: 'flex',
      alignItems: 'flex-start',
      gap: 14
    }}>
      <div style={{
        width: 36, height: 36,
        background: 'rgba(255,255,255,0.15)',
        borderRadius: 8,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0
      }}>
        <Settings size={18} />
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>Настройка интеграции с Битрикс24</div>
        <div style={{ fontSize: '0.85rem', opacity: 0.85, marginBottom: 12 }}>
          Привяжите приложение к Битрикс24, чтобы оно появилось в левом меню и в карточках сделок/контактов/компаний.
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            onClick={bindPlacements}
            disabled={binding}
            style={{
              background: 'rgba(255,255,255,0.15)',
              border: '1px solid rgba(255,255,255,0.3)',
              borderRadius: 6,
              padding: '6px 12px',
              color: '#fff',
              fontSize: '0.8rem',
              fontWeight: 500,
              cursor: binding ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', gap: 5
            }}
          >
            {binding ? <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Zap size={13} />}
            {binding ? 'Привязка...' : 'Привязать автоматически'}
          </button>

          <button
            onClick={openOAuth}
            style={{
              background: 'rgba(255,255,255,0.1)',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: 6,
              padding: '6px 12px',
              color: 'rgba(255,255,255,0.8)',
              fontSize: '0.8rem',
              cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 5
            }}
          >
            <ExternalLink size={13} />
            OAuth-авторизация
          </button>

          <button
            onClick={dismiss}
            style={{
              marginLeft: 'auto',
              background: 'transparent',
              border: 'none',
              color: 'rgba(255,255,255,0.5)',
              fontSize: '0.8rem',
              cursor: 'pointer',
              padding: '6px 8px'
            }}
          >
            Скрыть
          </button>
        </div>
      </div>
    </div>
  );
}
