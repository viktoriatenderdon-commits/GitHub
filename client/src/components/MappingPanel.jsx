import React from 'react';

// effectiveFields: [{entity,fieldName,label,source,defaultValue, detected}]
export default function MappingPanel({ fields, onChange }) {
  const update = (idx, patch) => {
    const next = fields.map((f, i) => (i === idx ? { ...f, ...patch } : f));
    onChange(next);
  };
  const remove = (idx) => onChange(fields.filter((_, i) => i !== idx));

  return (
    <div className="side" style={{ marginTop: 16 }}>
      <div className="side-h"><span>Настройка полей шаблона</span></div>
      <div className="side-b">
        {!fields.length && (
          <div className="muted small">
            Вставьте поля в документ — здесь появится их настройка (автоматический или ручной вывод).
          </div>
        )}
        {fields.map((f, i) => (
          <div key={f.entity + '.' + f.fieldName} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 10, marginBottom: 10 }}>
            <div className="row between" style={{ marginBottom: 6 }}>
              <span className="tok" style={{ fontSize: 12, fontFamily: 'monospace' }}>{`{{${f.entity}.${f.fieldName}}}`}</span>
            </div>
            <div className="small muted" style={{ marginBottom: 6 }}>{f.label || f.fieldName}</div>
            <div className="row" style={{ gap: 6 }}>
              <select value={f.source || 'auto'} onChange={(e) => update(i, { source: e.target.value })}>
                <option value="auto">Авто (из карточки)</option>
                <option value="manual">Вручную</option>
              </select>
            </div>
            <input
              type="text"
              placeholder={f.source === 'manual' ? 'Значение по умолчанию' : 'Резервное значение'}
              value={f.defaultValue || ''}
              onChange={(e) => update(i, { defaultValue: e.target.value })}
              style={{ marginTop: 6 }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
