'use client';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Columns,
  Combine,
  Minus,
  Plus,
  Rows,
  Split,
  Table2,
  X,
} from 'lucide-react';
import {
  addTableColumn,
  addTableRow,
  createDefaultCustomTable,
  mergeTableCells,
  normalizeColWidths,
  removeTableColumn,
  removeTableRow,
  unmergeTableCell,
  type CustomTable,
  type TableCellAlign,
} from '@/lib/custom-table';

interface Props {
  open: boolean;
  initialTable?: CustomTable | null;
  onSave: (table: CustomTable) => void;
  onClose: () => void;
}

export function TableBuilderModal({open, initialTable, onSave, onClose}: Props) {
  const [table, setTable] = useState<CustomTable>(() =>
    initialTable ? structuredClone(initialTable) : createDefaultCustomTable(3, 3),
  );
  const [anchor, setAnchor] = useState<{r: number; c: number}>({r: 0, c: 0});
  const [focus, setFocus] = useState<{r: number; c: number}>({r: 0, c: 0});
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTable(initialTable ? structuredClone(initialTable) : createDefaultCustomTable(3, 3));
    setAnchor({r: 0, c: 0});
    setFocus({r: 0, c: 0});
  }, [open, initialTable]);

  useEffect(() => {
    if (!open) return;
    const onUp = () => setDragging(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('mouseup', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const minR = Math.min(anchor.r, focus.r);
  const maxR = Math.max(anchor.r, focus.r);
  const minC = Math.min(anchor.c, focus.c);
  const maxC = Math.max(anchor.c, focus.c);
  const isMultiSelected = minR !== maxR || minC !== maxC;
  const activeCell = table.rows[anchor.r]?.[anchor.c];
  const canUnmerge = Boolean(
    activeCell && !activeCell.hidden && ((activeCell.colSpan ?? 1) > 1 || (activeCell.rowSpan ?? 1) > 1),
  );
  const colCount = table.rows[0]?.length || 1;

  function isCellSelected(r: number, c: number) {
    return r >= minR && r <= maxR && c >= minC && c <= maxC;
  }

  function updateCellText(r: number, c: number, text: string) {
    setTable(prev => ({
      ...prev,
      rows: prev.rows.map((row, ri) =>
        ri === r ? row.map((cell, ci) => (ci === c ? {...cell, text} : cell)) : row,
      ),
    }));
  }

  function applyToSelected(patch: {align?: TableCellAlign; bold?: boolean}) {
    setTable(prev => ({
      ...prev,
      rows: prev.rows.map((row, ri) =>
        row.map((cell, ci) =>
          ri >= minR && ri <= maxR && ci >= minC && ci <= maxC && !cell.hidden
            ? {...cell, ...patch}
            : cell,
        ),
      ),
    }));
  }

  function handleMerge() {
    if (!isMultiSelected) return;
    setTable(prev => mergeTableCells(prev, minR, minC, maxR, maxC));
    setAnchor({r: minR, c: minC});
    setFocus({r: minR, c: minC});
  }

  function handleUnmerge() {
    if (!canUnmerge) return;
    setTable(prev => unmergeTableCell(prev, anchor.r, anchor.c));
  }

  function handleColWidthChange(colIdx: number, val: number) {
    const clamped = Math.max(5, Math.min(90, val || 10));
    setTable(prev => {
      const next = [...prev.colWidths];
      next[colIdx] = clamped;
      return {...prev, colWidths: next};
    });
  }

  function handleEqualizeWidths() {
    setTable(prev => ({
      ...prev,
      colWidths: normalizeColWidths(prev.rows[0]?.length || 1),
    }));
  }

  const colSum = table.colWidths.reduce((a, b) => a + b, 0);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ออกแบบและแก้ไขตาราง"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1500,
        background: 'rgba(15, 23, 42, 0.5)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: 'min(940px, 96vw)',
          maxHeight: '90vh',
          background: '#F2F4F7',
          border: '1px solid #CBD5E1',
          borderRadius: 12,
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.28)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 16px',
            background: '#0D1014',
            color: '#F8FAFC',
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14.5}}>
            <Table2 size={17} color="#00E664" />
            <span>{initialTable ? 'แก้ไขตาราง' : 'สร้างตารางแบบกำหนดเอง'}</span>
            <span style={{fontSize: 11.5, color: '#94A3B8', fontWeight: 500}}>
              ({table.rows.length} แถว × {colCount} คอลัมน์ · กว้าง {table.widthPct}%)
            </span>
          </div>
          <button
            type="button"
            aria-label="ปิดหน้าต่างตาราง"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: '1px solid #2A323F',
              color: '#CBD5E1',
              borderRadius: 6,
              width: 28,
              height: 28,
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Size & Style Toolbar */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
            padding: '8px 14px',
            background: '#FFFFFF',
            borderBottom: '1px solid #E2E8F0',
            fontSize: 12,
          }}
        >
          <div style={{display: 'inline-flex', alignItems: 'center', gap: 4}}>
            <span style={{fontWeight: 600, color: '#475569'}}>ความกว้างตาราง:</span>
            {[60, 75, 85, 100].map(pct => (
              <button
                key={pct}
                type="button"
                onClick={() => setTable(t => ({...t, widthPct: pct}))}
                style={{
                  height: 26,
                  padding: '0 8px',
                  borderRadius: 6,
                  border: '1px solid #CBD5E1',
                  background: table.widthPct === pct ? '#0D1014' : '#F8FAFC',
                  color: table.widthPct === pct ? '#00E664' : '#334155',
                  fontWeight: 600,
                  fontSize: 11.5,
                  cursor: 'pointer',
                }}
              >
                {pct}%
              </button>
            ))}
            <input
              type="number"
              aria-label="ความกว้างตารางเป็นเปอร์เซ็นต์"
              min={40}
              max={100}
              value={table.widthPct}
              onChange={e =>
                setTable(t => ({
                  ...t,
                  widthPct: Math.max(40, Math.min(100, Number(e.target.value) || 100)),
                }))
              }
              style={{
                width: 54,
                height: 26,
                padding: '0 6px',
                borderRadius: 6,
                border: '1px solid #CBD5E1',
                fontSize: 12,
              }}
            />
          </div>

          <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: '#475569'}}>
            จัดวาง:
            <select
              value={table.align}
              onChange={e =>
                setTable(t => ({...t, align: e.target.value as 'left' | 'center' | 'right'}))
              }
              style={{height: 26, borderRadius: 6, border: '1px solid #CBD5E1', padding: '0 6px', fontSize: 12}}
            >
              <option value="left">ชิดซ้าย</option>
              <option value="center">กึ่งกลาง</option>
              <option value="right">ชิดขวา</option>
            </select>
          </label>

          <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: '#475569'}}>
            ตัวอักษร:
            <select
              value={table.fontPt}
              onChange={e => setTable(t => ({...t, fontPt: Number(e.target.value) || 14}))}
              style={{height: 26, borderRadius: 6, border: '1px solid #CBD5E1', padding: '0 6px', fontSize: 12}}
            >
              {[12, 13, 14, 15, 16].map(pt => (
                <option key={pt} value={pt}>
                  {pt} pt
                </option>
              ))}
            </select>
          </label>

          <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', color: '#1E293B'}}>
            <input
              type="checkbox"
              checked={table.compact}
              onChange={e => setTable(t => ({...t, compact: e.target.checked}))}
            />
            <span>ย่อช่องกระชับ</span>
          </label>

          <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', color: '#1E293B'}}>
            <input
              type="checkbox"
              checked={table.bordered}
              onChange={e => setTable(t => ({...t, bordered: e.target.checked}))}
            />
            <span>มีเส้นขอบ</span>
          </label>

          <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', color: '#1E293B'}}>
            <input
              type="checkbox"
              checked={table.headerRow}
              onChange={e => setTable(t => ({...t, headerRow: e.target.checked}))}
            />
            <span>แถวแรกเป็นหัวตาราง</span>
          </label>
        </div>

        {/* Structure & Merge Toolbar */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
            padding: '7px 14px',
            background: '#F8FAFC',
            borderBottom: '1px solid #E2E8F0',
            fontSize: 12,
          }}
        >
          <button
            type="button"
            onClick={() => setTable(t => addTableRow(t, maxR))}
            style={toolBtnStyle}
          >
            <Plus size={13} /> <Rows size={13} /> เพิ่มแถว
          </button>
          <button
            type="button"
            disabled={table.rows.length <= 1}
            onClick={() => {
              setTable(t => removeTableRow(t, anchor.r));
              setAnchor(a => ({r: Math.max(0, Math.min(table.rows.length - 2, a.r)), c: a.c}));
              setFocus(a => ({r: Math.max(0, Math.min(table.rows.length - 2, a.r)), c: a.c}));
            }}
            style={toolBtnStyle}
          >
            <Minus size={13} /> ลบแถว
          </button>
          <button
            type="button"
            disabled={colCount >= 12}
            onClick={() => setTable(t => addTableColumn(t, maxC))}
            style={toolBtnStyle}
          >
            <Plus size={13} /> <Columns size={13} /> เพิ่มคอลัมน์
          </button>
          <button
            type="button"
            disabled={colCount <= 1}
            onClick={() => {
              setTable(t => removeTableColumn(t, anchor.c));
              setAnchor(a => ({r: a.r, c: Math.max(0, Math.min(colCount - 2, a.c))}));
              setFocus(a => ({r: a.r, c: Math.max(0, Math.min(colCount - 2, a.c))}));
            }}
            style={toolBtnStyle}
          >
            <Minus size={13} /> ลบคอลัมน์
          </button>

          <span style={{width: 1, height: 18, background: '#CBD5E1', margin: '0 2px'}} />

          <button
            type="button"
            disabled={!isMultiSelected}
            onClick={handleMerge}
            style={{
              ...toolBtnStyle,
              background: isMultiSelected ? '#0D1014' : '#F1F5F9',
              color: isMultiSelected ? '#00E664' : '#94A3B8',
              borderColor: isMultiSelected ? '#0D1014' : '#CBD5E1',
            }}
            title="ลากคลุมหลายช่อง หรือกด Shift+คลิก แล้วกดผสานเซลล์"
          >
            <Combine size={13} /> ผสานเซลล์ (Merge)
          </button>

          <button
            type="button"
            disabled={!canUnmerge}
            onClick={handleUnmerge}
            style={toolBtnStyle}
            title="แยกเซลล์ที่ผสานไว้"
          >
            <Split size={13} /> แยกเซลล์
          </button>

          <span style={{width: 1, height: 18, background: '#CBD5E1', margin: '0 2px'}} />

          <button
            type="button"
            onClick={() => applyToSelected({align: 'left'})}
            style={toolBtnStyle}
            title="ชิดซ้าย"
            aria-label="จัดชิดซ้าย"
          >
            <AlignLeft size={13} />
          </button>
          <button
            type="button"
            onClick={() => applyToSelected({align: 'center'})}
            style={toolBtnStyle}
            title="กึ่งกลาง"
            aria-label="จัดกึ่งกลาง"
          >
            <AlignCenter size={13} />
          </button>
          <button
            type="button"
            onClick={() => applyToSelected({align: 'right'})}
            style={toolBtnStyle}
            title="ชิดขวา"
            aria-label="จัดชิดขวา"
          >
            <AlignRight size={13} />
          </button>
          <button
            type="button"
            onClick={() => applyToSelected({bold: !activeCell?.bold})}
            style={{
              ...toolBtnStyle,
              background: activeCell?.bold ? '#E2E8F0' : '#FFFFFF',
            }}
            title="ตัวหนา"
            aria-label="ทำตัวหนา"
          >
            <Bold size={13} />
          </button>

          <button
            type="button"
            onClick={handleEqualizeWidths}
            style={{...toolBtnStyle, marginLeft: 'auto'}}
            title="ปรับความกว้างทุกคอลัมน์ให้เท่ากัน"
          >
            เฉลี่ยความกว้างเท่ากัน
          </button>
        </div>

        {/* Interactive Table Grid */}
        <div style={{flex: 1, overflow: 'auto', padding: 14, background: '#E6EBF0'}}>
          <div style={{fontSize: 11.5, color: '#475569', marginBottom: 8}}>
            เคล็ดลับ: กด <strong>Shift + คลิก</strong> หรือ <strong>คลิกลากคลุม</strong> หลายช่องเพื่อกด <strong>ผสานเซลล์ (Merge)</strong> · ปรับ % ความกว้างแต่ละคอลัมน์ได้ด้านบนตาราง
            {colSum !== 100 && (
              <span style={{marginLeft: 8, color: '#B45309', fontWeight: 600}}>
                (ผลรวมคอลัมน์ตอนนี้ {colSum}% — ระบบจะปรับสัดส่วนให้อัตโนมัติตอนบันทึก)
              </span>
            )}
          </div>

          <div
            style={{
              width: `${table.widthPct}%`,
              margin:
                table.align === 'center'
                  ? '0 auto'
                  : table.align === 'right'
                    ? '0 0 0 auto'
                    : '0 auto 0 0',
              background: '#FFFFFF',
              padding: 10,
              borderRadius: 8,
              border: '1px solid #CBD5E1',
              boxShadow: '0 4px 14px rgba(15, 23, 42, 0.08)',
              transition: 'width 0.15s ease',
            }}
          >
            {/* Column Width Controls */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: table.colWidths.map(w => `${w}fr`).join(' '),
                gap: 4,
                marginBottom: 6,
              }}
            >
              {table.colWidths.map((w, ci) => (
                <div
                  key={ci}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                    fontSize: 11,
                    color: '#64748B',
                  }}
                >
                  <input
                    type="number"
                    aria-label={`ความกว้างคอลัมน์ ${ci + 1}`}
                    min={5}
                    max={90}
                    value={w}
                    onChange={e => handleColWidthChange(ci, Number(e.target.value))}
                    style={{
                      width: 44,
                      height: 22,
                      textAlign: 'center',
                      border: '1px solid #CBD5E1',
                      borderRadius: 4,
                      fontSize: 11,
                      padding: 0,
                    }}
                  />
                  <span>%</span>
                </div>
              ))}
            </div>

            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                tableLayout: 'fixed',
                fontSize: `${table.fontPt}pt`,
              }}
            >
              <colgroup>
                {table.colWidths.map((w, ci) => (
                  <col key={ci} style={{width: `${(w / Math.max(1, colSum)) * 100}%`}} />
                ))}
              </colgroup>
              <tbody>
                {table.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, c) => {
                      if (cell.hidden) return null;
                      const selected = isCellSelected(r, c);
                      const isHeader = table.headerRow && r === 0;
                      return (
                        <td
                          key={c}
                          colSpan={cell.colSpan}
                          rowSpan={cell.rowSpan}
                          onMouseDown={e => {
                            if (e.shiftKey) {
                              setFocus({r, c});
                            } else {
                              setAnchor({r, c});
                              setFocus({r, c});
                              setDragging(true);
                            }
                          }}
                          onMouseEnter={() => {
                            if (dragging) setFocus({r, c});
                          }}
                          style={{
                            border: table.bordered ? '1px solid #64748B' : '1px dashed #CBD5E1',
                            background: selected
                              ? '#DCFCE7'
                              : isHeader
                                ? '#F1F5F9'
                                : '#FFFFFF',
                            padding: table.compact ? '3px 5px' : '6px 8px',
                            verticalAlign: 'top',
                            outline: selected ? '2px solid #00B850' : 'none',
                            outlineOffset: -2,
                          }}
                        >
                          <textarea
                            rows={1}
                            value={cell.text}
                            onChange={e => updateCellText(r, c, e.target.value)}
                            onFocus={() => {
                              if (!dragging) {
                                setAnchor({r, c});
                                setFocus({r, c});
                              }
                            }}
                            style={{
                              width: '100%',
                              minHeight: table.compact ? 22 : 28,
                              border: 0,
                              outline: 'none',
                              resize: 'vertical',
                              background: 'transparent',
                              fontFamily: 'inherit',
                              fontSize: 'inherit',
                              fontWeight: cell.bold || isHeader ? 700 : 400,
                              textAlign: cell.align || 'left',
                              color: '#0F172A',
                              padding: 0,
                              lineHeight: 1.35,
                            }}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 8,
            padding: '10px 14px',
            background: '#FFFFFF',
            borderTop: '1px solid #E2E8F0',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              height: 34,
              padding: '0 14px',
              borderRadius: 7,
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#334155',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({
                ...table,
                colWidths: normalizeColWidths(colCount, table.colWidths),
              });
            }}
            style={{
              height: 34,
              padding: '0 16px',
              borderRadius: 7,
              border: '1px solid #00E664',
              background: '#00E664',
              color: '#06140A',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            {initialTable ? 'บันทึกการแก้ไขตาราง' : 'แทรกตารางลงเอกสาร'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const toolBtnStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  height: 28,
  padding: '0 9px',
  borderRadius: 6,
  border: '1px solid #CBD5E1',
  background: '#FFFFFF',
  color: '#1E293B',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
};
