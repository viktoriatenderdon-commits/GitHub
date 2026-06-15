import React, { useEffect, useRef } from 'react';

const TOOLS = [
  { cmd: 'bold', icon: 'B', title: 'Жирный', style: { fontWeight: 700 } },
  { cmd: 'italic', icon: 'I', title: 'Курсив', style: { fontStyle: 'italic' } },
  { cmd: 'underline', icon: 'U', title: 'Подчёркнутый', style: { textDecoration: 'underline' } },
  { sep: true },
  { cmd: 'formatBlock', arg: 'H1', icon: 'H1', title: 'Заголовок 1' },
  { cmd: 'formatBlock', arg: 'H2', icon: 'H2', title: 'Заголовок 2' },
  { cmd: 'formatBlock', arg: 'P', icon: '¶', title: 'Абзац' },
  { sep: true },
  { cmd: 'insertUnorderedList', icon: '•', title: 'Маркированный список' },
  { cmd: 'insertOrderedList', icon: '1.', title: 'Нумерованный список' },
  { sep: true },
  { cmd: 'justifyLeft', icon: '⯇', title: 'По левому краю' },
  { cmd: 'justifyCenter', icon: '≡', title: 'По центру' },
  { cmd: 'justifyRight', icon: '⯈', title: 'По правому краю' },
];

// Imperative handle via ref forwarding for token insertion.
const RichEditor = React.forwardRef(function RichEditor({ value, onChange }, ref) {
  const elRef = useRef(null);
  const savedRange = useRef(null);

  useEffect(() => {
    if (elRef.current && elRef.current.innerHTML !== (value || '')) {
      elRef.current.innerHTML = value || '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && elRef.current.contains(sel.anchorNode)) {
      savedRange.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    sel.removeAllRanges();
    if (savedRange.current) {
      sel.addRange(savedRange.current);
    } else {
      // place caret at end
      const r = document.createRange();
      r.selectNodeContents(elRef.current);
      r.collapse(false);
      sel.addRange(r);
    }
  };

  const emit = () => onChange(elRef.current.innerHTML);

  const exec = (cmd, arg) => {
    elRef.current.focus();
    restoreSelection();
    document.execCommand(cmd, false, arg);
    saveSelection();
    emit();
  };

  React.useImperativeHandle(ref, () => ({
    insertToken(token) {
      elRef.current.focus();
      restoreSelection();
      document.execCommand('insertText', false, `{{${token}}}`);
      saveSelection();
      emit();
    },
  }));

  return (
    <div>
      <div className="toolbar">
        {TOOLS.map((t, i) =>
          t.sep ? (
            <span className="sep" key={i} />
          ) : (
            <button
              key={i}
              title={t.title}
              style={t.style}
              onMouseDown={(e) => {
                e.preventDefault();
                exec(t.cmd, t.arg);
              }}
            >
              {t.icon}
            </button>
          ),
        )}
      </div>
      <div
        className="doc-edit"
        ref={elRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emit}
        onKeyUp={saveSelection}
        onMouseUp={saveSelection}
        onBlur={() => {
          saveSelection();
          emit();
        }}
      />
    </div>
  );
});

export default RichEditor;
