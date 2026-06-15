import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, download } from './api.js';
import FieldPalette from './components/FieldPalette.jsx';
import RichEditor from './components/RichEditor.jsx';
import GridEditor from './components/GridEditor.jsx';
import PdfEditor from './components/PdfEditor.jsx';
import MappingPanel from './components/MappingPanel.jsx';
import GenerateModal from './components/GenerateModal.jsx';

const TOKEN_RE = /\{\{\s*([a-zA-Z]+)\.([A-Za-z0-9_]+)\s*\}\}/g;

const PLACEMENT_ENTITY = {
  CRM_DEAL_DETAIL_TAB: 'deal',
  CRM_DEAL_DETAIL_TOOLBAR: 'deal',
  CRM_COMPANY_DETAIL_TAB: 'company',
  CRM_COMPANY_DETAIL_TOOLBAR: 'company',
  CRM_CONTACT_DETAIL_TAB: 'contact',
  CRM_CONTACT_DETAIL_TOOLBAR: 'contact',
};

function detectCardContext() {
  try {
    const p = new URLSearchParams(window.location.search);
    const placement = p.get('placement');
    const entity = PLACEMENT_ENTITY[placement];
    if (!entity) return null;
    const opts = JSON.parse(p.get('placement_options') || '{}');
    const id = opts.ID || opts.id;
    if (!id) return null;
    return { entity, id: String(id) };
  } catch {
    return null;
  }
}

function computeEffectiveFields(template, catalog) {
  const tokens = new Map();
  const addToken = (entity, fieldName) => {
    const t = `${entity.toLowerCase()}.${fieldName}`;
    if (!tokens.has(t)) tokens.set(t, { entity: entity.toLowerCase(), fieldName });
  };
  if (template.type === 'pdf') {
    (template.pdfPlacements || []).forEach((p) => addToken(p.entity, p.fieldName));
  } else if (template.type === 'xlsx') {
    (template.grid || []).forEach((row) => (row || []).forEach((cell) => {
      let m;
      const re = new RegExp(TOKEN_RE.source, 'g');
      while ((m = re.exec(String(cell || ''))) !== null) addToken(m[1], m[2]);
    }));
  } else {
    let m;
    const re = new RegExp(TOKEN_RE.source, 'g');
    while ((m = re.exec(template.content || '')) !== null) addToken(m[1], m[2]);
  }
  const cfg = new Map((template.fields || []).map((f) => [`${f.entity}.${f.fieldName}`, f]));
  const labelFor = (entity, fieldName) => {
    const grp = catalog[entity];
    const found = grp?.fields?.find((x) => x.name === fieldName);
    return found?.label || fieldName;
  };
  return [...tokens.values()].map((t) => {
    const key = `${t.entity}.${t.fieldName}`;
    const c = cfg.get(key) || {};
    return {
      entity: t.entity,
      fieldName: t.fieldName,
      label: labelFor(t.entity, t.fieldName),
      source: c.source || 'auto',
      defaultValue: c.defaultValue || '',
    };
  });
}

export default function App() {
  const [me, setMe] = useState(null);
  const [catalog, setCatalog] = useState({});
  const [templates, setTemplates] = useState([]);
  const [view, setView] = useState({ name: 'list' });
  const [toast, setToast] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const cardContext = useMemo(detectCardContext, []);

  const showToast = (msg, type = '') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  };

  const loadTemplates = async () => {
    const r = await api.listTemplates();
    setTemplates(r.items || []);
  };

  useEffect(() => {
    (async () => {
      try {
        const [m, f] = await Promise.all([api.me(), api.fields()]);
        setMe(m);
        setCatalog(f);
        await loadTemplates();
      } catch (e) {
        showToast('Ошибка загрузки: ' + e.message, 'err');
      }
    })();
  }, []);

  if (!me) {
    return (
      <div className="loading-full">
        <span className="spinner" /> Загрузка приложения…
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="logo">
          <span className="dot">Д</span> Конструктор документов
        </div>
        <div className="spacer" />
        <div className="user">
          <b>{me.displayName || 'Пользователь'}</b>
          {me.portal || ''}
        </div>
      </header>

      {view.name === 'list' && (
        <ListView
          templates={templates}
          me={me}
          cardContext={cardContext}
          onOpen={(id) => setView({ name: 'editor', id })}
          onCreate={() => setShowCreate(true)}
          onUploaded={loadTemplates}
          onDeleted={loadTemplates}
          onGenerate={(t) => setView({ name: 'generate', template: t })}
          showToast={showToast}
          catalog={catalog}
        />
      )}

      {view.name === 'editor' && (
        <EditorView
          id={view.id}
          catalog={catalog}
          cardContext={cardContext}
          onBack={() => { setView({ name: 'list' }); loadTemplates(); }}
          showToast={showToast}
        />
      )}

      {view.name === 'generate' && (
        <GenerateModal
          template={view.template}
          effectiveFields={computeEffectiveFields(view.template, catalog)}
          context={cardContext}
          onClose={() => setView({ name: 'list' })}
          toast={showToast}
        />
      )}

      {showCreate && (
        <CreateModal
          onClose={() => setShowCreate(false)}
          onCreated={async (id) => {
            setShowCreate(false);
            await loadTemplates();
            setView({ name: 'editor', id });
          }}
          showToast={showToast}
        />
      )}

      {toast && <div className={`toast ${toast.type}`}>{toast.msg}</div>}
    </div>
  );
}

function ListView({ templates, me, cardContext, onOpen, onCreate, onUploaded, onDeleted, onGenerate, showToast, catalog }) {
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await api.uploadTemplate(fd);
      if (r.warning) showToast(r.warning, '');
      else showToast('Шаблон загружен', 'ok');
      await onUploaded();
      onOpen(r.template.id);
    } catch (e) {
      showToast('Ошибка загрузки: ' + e.message, 'err');
    } finally {
      setUploading(false);
    }
  };

  const del = async (id) => {
    if (!confirm('Удалить шаблон?')) return;
    await api.deleteTemplate(id);
    showToast('Удалено', 'ok');
    onDeleted();
  };

  return (
    <div className="container">
      <div className="page-head">
        <div>
          <h1>Шаблоны документов</h1>
          <p>Загружайте doc, docx, xlsx, pdf, редактируйте и привязывайте поля сделок, компаний и контактов.</p>
        </div>
        <div className="row wrap">
          <input
            ref={fileRef}
            type="file"
            accept=".doc,.docx,.xls,.xlsx,.pdf"
            style={{ display: 'none' }}
            onChange={(e) => upload(e.target.files[0])}
          />
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading ? <span className="spinner" /> : '⬆'} Загрузить файл
          </button>
          <button className="btn primary" onClick={onCreate}>+ Создать шаблон</button>
        </div>
      </div>

      {cardContext && (
        <div className="hint">
          Приложение открыто из карточки ({cardContext.entity === 'deal' ? 'Сделка' : cardContext.entity === 'company' ? 'Компания' : 'Контакт'} #{cardContext.id}).
          При формировании документа поля подставятся автоматически из этой карточки.
        </div>
      )}

      {!templates.length ? (
        <div className="empty">
          <div className="ic">📄</div>
          <p>Пока нет шаблонов. Загрузите файл или создайте шаблон с нуля.</p>
        </div>
      ) : (
        <div className="grid">
          {templates.map((t) => (
            <div className="card" key={t.id}>
              <div className="row between">
                <span className={`badge ${t.type}`}>{t.type}</span>
                <span className="meta">{new Date(t.updatedAt).toLocaleDateString('ru-RU')}</span>
              </div>
              <div className="title">{t.name}</div>
              <div className="meta">{t.ownerName ? `Автор: ${t.ownerName}` : 'Общий шаблон'}</div>
              <div className="actions">
                <button className="btn sm primary" onClick={() => onGenerate(t)}>Сформировать</button>
                <button className="btn sm" onClick={() => onOpen(t.id)}>Редактировать</button>
                {t.originalFile && (
                  <a className="btn sm" href={api.originalUrl(t.id)}>Оригинал</a>
                )}
                <button className="btn sm danger" onClick={() => del(t.id)}>Удалить</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CreateModal({ onClose, onCreated, showToast }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('html');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!name.trim()) return showToast('Введите название', 'err');
    setBusy(true);
    try {
      const data = { name: name.trim(), type, content: type === 'html' ? '<h1>Новый документ</h1><p>Текст шаблона…</p>' : '', grid: type === 'xlsx' ? [['', '', '']] : null, fields: [] };
      const r = await api.createTemplate(data);
      onCreated(r.id);
    } catch (e) {
      showToast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-h"><span>Новый шаблон</span><button className="btn ghost sm" onClick={onClose}>✕</button></div>
        <div className="modal-b">
          <label className="fld">
            <span>Название</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Например: Договор поставки" autoFocus />
          </label>
          <label className="fld">
            <span>Тип шаблона</span>
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="html">Текстовый документ (Word / PDF)</option>
              <option value="xlsx">Таблица Excel</option>
            </select>
          </label>
          <p className="muted small">PDF-шаблоны создаются через загрузку готового PDF-файла.</p>
        </div>
        <div className="modal-f">
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" onClick={create} disabled={busy}>{busy ? <span className="spinner" /> : ''} Создать</button>
        </div>
      </div>
    </div>
  );
}

function EditorView({ id, catalog, cardContext, onBack, showToast }) {
  const [template, setTemplate] = useState(null);
  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const [grid, setGrid] = useState(null);
  const [pdfPlacements, setPdfPlacements] = useState([]);
  const [fieldsCfg, setFieldsCfg] = useState([]);
  const [armedField, setArmedField] = useState(null);
  const [armedLabel, setArmedLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [showGen, setShowGen] = useState(false);
  const editorRef = useRef(null);

  useEffect(() => {
    (async () => {
      const t = await api.getTemplate(id);
      setTemplate(t);
      setName(t.name);
      setContent(t.content || '');
      setGrid(t.grid || (t.type === 'xlsx' ? [['', '', '']] : null));
      setPdfPlacements(t.pdfPlacements || []);
      setFieldsCfg(t.fields || []);
    })();
  }, [id]);

  const liveTemplate = useMemo(
    () => template && { ...template, name, content, grid, pdfPlacements, fields: fieldsCfg },
    [template, name, content, grid, pdfPlacements, fieldsCfg],
  );

  const effectiveFields = useMemo(
    () => (liveTemplate ? computeEffectiveFields(liveTemplate, catalog) : []),
    [liveTemplate, catalog],
  );

  if (!template) {
    return <div className="loading-full"><span className="spinner" /> Загрузка шаблона…</div>;
  }

  const onPickField = (entity, fieldName, label) => {
    if (template.type === 'pdf') {
      setArmedField({ entity, fieldName });
      setArmedLabel(label);
      return;
    }
    editorRef.current?.insertToken(`${entity}.${fieldName}`);
  };

  const save = async () => {
    setSaving(true);
    try {
      // persist field config from effectiveFields (source/defaultValue)
      const cfg = effectiveFields.map((f) => ({
        entity: f.entity,
        fieldName: f.fieldName,
        source: f.source,
        defaultValue: f.defaultValue,
      }));
      const updated = await api.updateTemplate(id, {
        name,
        content,
        grid,
        pdfPlacements,
        fields: cfg,
      });
      setTemplate(updated);
      setFieldsCfg(updated.fields || []);
      showToast('Сохранено', 'ok');
    } catch (e) {
      showToast(e.message, 'err');
    } finally {
      setSaving(false);
    }
  };

  // Merge effectiveFields config back when user edits mapping panel
  const onMappingChange = (next) => {
    setFieldsCfg(next.map((f) => ({ entity: f.entity, fieldName: f.fieldName, source: f.source, defaultValue: f.defaultValue })));
  };

  return (
    <div className="container">
      <div className="page-head">
        <div className="row" style={{ flex: 1 }}>
          <button className="btn ghost" onClick={onBack}>← Назад</button>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ maxWidth: 360, fontWeight: 600 }}
          />
          <span className={`badge ${template.type}`}>{template.type}</span>
        </div>
        <div className="row">
          <button className="btn green" onClick={save} disabled={saving}>{saving ? <span className="spinner" /> : '💾'} Сохранить</button>
          <button className="btn primary" onClick={async () => { await save(); setShowGen(true); }}>Сформировать</button>
        </div>
      </div>

      <div className="editor">
        <div>
          {(template.type === 'docx' || template.type === 'html') && (
            <RichEditor ref={editorRef} value={content} onChange={setContent} />
          )}
          {template.type === 'xlsx' && (
            <GridEditor ref={editorRef} grid={grid} onChange={setGrid} />
          )}
          {template.type === 'pdf' && (
            <PdfEditor
              templateId={id}
              pdfPages={template.pdfPages}
              placements={pdfPlacements}
              onChange={setPdfPlacements}
              armedField={armedField}
              fieldLabel={armedLabel}
            />
          )}
          <p className="muted small" style={{ marginTop: 10 }}>
            Подсказка: вставляйте поля как <code>{'{{entity.FIELD}}'}</code>. Например <code>{'{{deal.TITLE}}'}</code>, <code>{'{{company.TITLE}}'}</code>, <code>{'{{contact.NAME}}'}</code>.
          </p>
        </div>
        <div>
          <FieldPalette
            fields={catalog}
            onPick={onPickField}
            selected={armedField ? `${armedField.entity}.${armedField.fieldName}` : null}
          />
          <MappingPanel fields={effectiveFields} onChange={onMappingChange} />
        </div>
      </div>

      {showGen && (
        <GenerateModal
          template={liveTemplate}
          effectiveFields={effectiveFields}
          context={cardContext}
          onClose={() => setShowGen(false)}
          toast={showToast}
        />
      )}
    </div>
  );
}
