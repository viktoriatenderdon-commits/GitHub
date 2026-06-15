import React, { useRef } from 'react';

const GridEditor = React.forwardRef(function GridEditor({ grid, onChange }, ref) {
  const focused = useRef({ r: 0, c: 0 });
  const data = grid && grid.length ? grid : [['', '', '']];
  const cols = Math.max(...data.map((r) => r.length), 1);

  const setCell = (r, c, v) => {
    const next = data.map((row) => row.slice());
    while (next[r].length < cols) next[r].push('');
    next[r][c] = v;
    onChange(next);
  };

  const addRow = () => onChange([...data.map((r) => r.slice()), Array(cols).fill('')]);
  const addCol = () => onChange(data.map((r) => [...r, '']));
  const delRow = () => data.length > 1 && onChange(data.slice(0, -1).map((r) => r.slice()));
  const delCol = () => cols > 1 && onChange(data.map((r) => r.slice(0, cols - 1)));

  React.useImperativeHandle(ref, () => ({
    insertToken(token) {
      const { r, c } = focused.current;
      const cur = (data[r] && data[r][c]) || '';
      setCell(r, c, `${cur}{{${token}}}`);
    },
  }));

  return (
    <div>
      <div className="row wrap" style={{ marginBottom: 10 }}>
        <button className="btn sm" onClick={addRow}>+ строка</button>
        <button className="btn sm" onClick={addCol}>+ столбец</button>
        <button className="btn sm" onClick={delRow}>− строка</button>
        <button className="btn sm" onClick={delCol}>− столбец</button>
      </div>
      <div style={{ overflow: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
        <table className="grid-table">
          <tbody>
            {data.map((row, r) => (
              <tr key={r}>
                {Array.from({ length: cols }).map((_, c) => (
                  <td key={c}>
                    <input
                      type="text"
                      value={row[c] || ''}
                      onFocusCapture={() => (focused.current = { r, c })}
                      onFocus={() => (focused.current = { r, c })}
                      onChange={(e) => setCell(r, c, e.target.value)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ marginTop: 8 }}>
        Вставляйте поля из карточек в ячейки — кликните по ячейке, затем по полю справа.
      </p>
    </div>
  );
});

export default GridEditor;
