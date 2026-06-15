import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

const TARGET_W = 760;

export default function PdfEditor({ templateId, pdfPages, placements, onChange, armedField, fieldLabel }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const pdfRef = useRef(null);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const dragRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const res = await fetch(`/api/templates/${templateId}/original`, { credentials: 'same-origin' });
        const buf = await res.arrayBuffer();
        if (cancelled) return;
        const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
        pdfRef.current = pdf;
        await renderPage(1, pdf);
      } catch (e) {
        setErr('Не удалось отобразить PDF: ' + e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateId]);

  async function renderPage(n, pdf = pdfRef.current) {
    if (!pdf) return;
    const p = await pdf.getPage(n);
    const baseVp = p.getViewport({ scale: 1 });
    const s = TARGET_W / baseVp.width;
    setScale(s);
    const vp = p.getViewport({ scale: s });
    const canvas = canvasRef.current;
    canvas.width = vp.width;
    canvas.height = vp.height;
    canvas.style.width = vp.width + 'px';
    canvas.style.height = vp.height + 'px';
    const ctx = canvas.getContext('2d');
    await p.render({ canvasContext: ctx, viewport: vp }).promise;
    setPage(n);
  }

  const gotoPage = (n) => {
    if (n < 1 || n > (pdfPages || 1)) return;
    renderPage(n);
  };

  const onCanvasClick = (e) => {
    if (!armedField) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const cssX = e.clientX - rect.left;
    const cssY = e.clientY - rect.top;
    const next = [
      ...(placements || []),
      {
        id: Math.random().toString(36).slice(2),
        page,
        x: Math.round(cssX / scale),
        y: Math.round(cssY / scale),
        entity: armedField.entity,
        fieldName: armedField.fieldName,
        label: fieldLabel || `${armedField.entity}.${armedField.fieldName}`,
        size: 11,
      },
    ];
    onChange(next);
  };

  const startDrag = (e, pl) => {
    e.stopPropagation();
    dragRef.current = { id: pl.id, startX: e.clientX, startY: e.clientY, ox: pl.x, oy: pl.y };
    window.addEventListener('pointermove', onDrag);
    window.addEventListener('pointerup', endDrag);
  };
  const onDrag = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / scale;
    const dy = (e.clientY - d.startY) / scale;
    onChange(
      (placements || []).map((p) =>
        p.id === d.id ? { ...p, x: Math.round(d.ox + dx), y: Math.round(d.oy + dy) } : p,
      ),
    );
  };
  const endDrag = () => {
    dragRef.current = null;
    window.removeEventListener('pointermove', onDrag);
    window.removeEventListener('pointerup', endDrag);
  };

  const removePl = (id) => onChange((placements || []).filter((p) => p.id !== id));
  const setSize = (id, size) =>
    onChange((placements || []).map((p) => (p.id === id ? { ...p, size: Number(size) || 11 } : p)));

  const pageMarkers = (placements || []).filter((p) => p.page === page);

  return (
    <div>
      <div className="row between wrap" style={{ marginBottom: 10 }}>
        <div className="row">
          <button className="btn sm" onClick={() => gotoPage(page - 1)} disabled={page <= 1}>←</button>
          <span className="small">Стр. {page} / {pdfPages || 1}</span>
          <button className="btn sm" onClick={() => gotoPage(page + 1)} disabled={page >= (pdfPages || 1)}>→</button>
        </div>
        <span className="small muted">
          {armedField ? `Кликните по документу, чтобы поставить поле «${fieldLabel}»` : 'Выберите поле справа, затем кликните по документу'}
        </span>
      </div>
      {err && <div className="hint">{err}</div>}
      {loading && <div className="loading-full"><span className="spinner" /> Загрузка PDF…</div>}
      <div
        className="pdf-wrap"
        ref={wrapRef}
        onClick={onCanvasClick}
        style={{ cursor: armedField ? 'crosshair' : 'default', display: loading ? 'none' : 'inline-block' }}
      >
        <canvas ref={canvasRef} />
        {pageMarkers.map((pl) => (
          <div
            key={pl.id}
            className="pdf-marker"
            style={{ left: pl.x * scale, top: pl.y * scale }}
            onPointerDown={(e) => startDrag(e, pl)}
            title="Перетащите для перемещения"
          >
            {pl.label}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 14 }}>
        <div className="grp-title" style={{ marginBottom: 6 }}>Размещённые поля</div>
        {!(placements || []).length && <div className="muted small">Пока нет полей. Выберите поле и кликните по документу.</div>}
        {(placements || []).map((pl) => (
          <div className="row between" key={pl.id} style={{ marginBottom: 6 }}>
            <span className="small">
              <b>{pl.label}</b> <span className="muted">(стр. {pl.page})</span>
            </span>
            <div className="row">
              <input
                type="number"
                value={pl.size}
                onChange={(e) => setSize(pl.id, e.target.value)}
                style={{ width: 64 }}
                title="Размер шрифта"
              />
              <button className="btn sm danger" onClick={() => removePl(pl.id)}>✕</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
