import React, { useEffect, useMemo, useState } from 'react';
import { api, download } from '../api.js';

const ENTITY_LABELS = { deal: 'Сделка', company: 'Компания', contact: 'Контакт' };

export default function GenerateModal({ template, effectiveFields, context, onClose, toast }) {
  // context: optional { entity, id } when opened from a CRM card.
  const autoFields = effectiveFields.filter((f) => (f.source || 'auto') === 'auto');
  const manualFields = effectiveFields.filter((f) => f.source === 'manual');
  const referencedEntities = [...new Set(effectiveFields.map((f) => f.entity))];

  const defaultEntity = context?.entity || (referencedEntities.includes('deal') ? 'deal' : referencedEntities[0] || 'deal');
  const [entity, setEntity] = useState(defaultEntity);
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [picked, setPicked] = useState(context?.id ? { id: context.id, title: `#${context.id}` } : null);
  const [manualValues, setManualValues] = useState(() => {
    const init = {};
    manualFields.forEach((f) => (init[`${f.entity}.${f.fieldName}`] = f.defaultValue || ''));
    return init;
  });
  const [busy, setBusy] = useState(false);

  const formats = useMemo(() => {
    if (template.type === 'xlsx') return [['xlsx', 'Excel (.xlsx)']];
    if (template.type === 'pdf') return [['pdf', 'PDF (.pdf)']];
    return [
      ['docx', 'Word (.docx)'],
      ['pdf', 'PDF (.pdf)'],
      ['html', 'HTML'],
    ];
  }, [template.type]);
  const [format, setFormat] = useState(formats[0][0]);

  useEffect(() => {
    let active = true;
    if (autoFields.length === 0) return;
    const t = setTimeout(async () => {
      try {
        const r = await api.searchEntities(entity, q);
        if (active) setResults(r.items || []);
      } catch {}
    }, 250);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [q, entity, autoFields.length]);

  const generate = async () => {
    setBusy(true);
    try {
      const payload = {
        entity,
        entityId: picked?.id || null,
        format,
        manualValues,
      };
      const { blob, filename } = await api.generate(template.id, payload);
      download(blob, filename);
      toast('Документ сформирован', 'ok');
      onClose();
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-h">
          <span>Сформировать документ</span>
          <button className="btn ghost sm" onClick={onClose}>✕</button>
        </div>
        <div className="modal-b">
          <div className="muted small" style={{ marginBottom: 14 }}>
            Шаблон: <b>{template.name}</b>
          </div>

          {autoFields.length > 0 && (
            <>
              <label className="fld">
                <span>Источник данных (карточка)</span>
                <select
                  value={entity}
                  onChange={(e) => {
                    setEntity(e.target.value);
                    setPicked(null);
                    setResults([]);
                  }}
                >
                  {Object.entries(ENTITY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              {context?.id && (
                <div className="hint">Документ откроется с данными текущей карточки ({ENTITY_LABELS[context.entity]} #{context.id}). Можно выбрать другую запись ниже.</div>
              )}
              <label className="fld">
                <span>Найти запись</span>
                <input
                  type="search"
                  placeholder={`Поиск: ${ENTITY_LABELS[entity]}…`}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>
              {picked && (
                <div className="small" style={{ marginBottom: 8 }}>
                  Выбрано: <b>{picked.title}</b> <button className="btn ghost sm" onClick={() => setPicked(null)}>сбросить</button>
                </div>
              )}
              {!picked && results.length > 0 && (
                <div style={{ maxHeight: 160, overflow: 'auto', border: '1px solid var(--border)', borderRadius: 8, marginBottom: 12 }}>
                  {results.map((r) => (
                    <div
                      key={r.id}
                      className="field-item"
                      style={{ border: 'none', borderRadius: 0, margin: 0 }}
                      onClick={() => {
                        setPicked(r);
                        setResults([]);
                      }}
                    >
                      <span className="fn">{r.title}</span>
                      <span className="fc">#{r.id}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="muted small">Поля с автоматическим выводом подставятся из выбранной карточки (включая связанные компанию и контакт сделки).</p>
            </>
          )}

          {manualFields.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="grp-title" style={{ marginBottom: 8 }}>Поля для ручного ввода</div>
              {manualFields.map((f) => {
                const key = `${f.entity}.${f.fieldName}`;
                return (
                  <label className="fld" key={key}>
                    <span>{f.label || key}</span>
                    <input
                      type="text"
                      value={manualValues[key] || ''}
                      onChange={(e) => setManualValues({ ...manualValues, [key]: e.target.value })}
                    />
                  </label>
                );
              })}
            </div>
          )}

          <label className="fld" style={{ marginTop: 6 }}>
            <span>Формат файла</span>
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              {formats.map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="modal-f">
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" onClick={generate} disabled={busy}>
            {busy ? <span className="spinner" /> : '⬇'} Сформировать и скачать
          </button>
        </div>
      </div>
    </div>
  );
}
