import React, { useMemo, useState } from 'react';

export default function FieldPalette({ fields, onPick, selected, title = 'Поля из карточек' }) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const out = [];
    for (const [entity, info] of Object.entries(fields || {})) {
      const list = (info.fields || []).filter(
        (f) =>
          !q ||
          f.label.toLowerCase().includes(q.toLowerCase()) ||
          f.name.toLowerCase().includes(q.toLowerCase()),
      );
      if (list.length) out.push({ entity, label: info.label, list });
    }
    return out;
  }, [fields, q]);

  return (
    <div className="side">
      <div className="side-h">
        <span>{title}</span>
      </div>
      <div className="side-b">
        <input
          type="search"
          placeholder="Поиск поля…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ marginBottom: 12 }}
        />
        {groups.map((g) => (
          <div className="field-group" key={g.entity}>
            <div className="grp-title">{g.label}</div>
            {g.list.map((f) => {
              const token = `${g.entity}.${f.name}`;
              const active = selected === token;
              return (
                <div
                  className="field-item"
                  key={token}
                  onClick={() => onPick(g.entity, f.name, f.label)}
                  style={active ? { borderColor: 'var(--brand)', background: 'var(--accent)' } : null}
                  title={`{{${token}}}`}
                >
                  <span className="fn">{f.label}</span>
                  <span className="fc">{f.name}</span>
                </div>
              );
            })}
          </div>
        ))}
        {!groups.length && <div className="muted small">Поля не найдены.</div>}
      </div>
    </div>
  );
}
