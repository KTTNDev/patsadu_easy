export type TableCellAlign = 'left' | 'center' | 'right';

export interface CustomTableCell {
  text: string;
  colSpan?: number;
  rowSpan?: number;
  align?: TableCellAlign;
  bold?: boolean;
  hidden?: boolean;
}

export interface CustomTable {
  widthPct: number; // 40..100
  align: 'left' | 'center' | 'right';
  fontPt: number; // 11..18
  compact: boolean;
  bordered: boolean;
  headerRow: boolean;
  colWidths: number[]; // percentages summing to ~100
  rows: CustomTableCell[][];
}

export const TABLE_TOKEN_PREFIX = '[[TABLE:';
export const TABLE_TOKEN_SUFFIX = ']]';

export function normalizeColWidths(colCount: number, widths?: number[]): number[] {
  const count = Math.max(1, colCount);
  if (!widths || widths.length !== count || widths.some(w => !Number.isFinite(w) || w <= 0)) {
    const base = Math.floor(100 / count);
    const arr = Array.from({length: count}, () => base);
    arr[count - 1] += 100 - base * count;
    return arr;
  }
  const sum = widths.reduce((a, b) => a + b, 0);
  if (sum <= 0) return normalizeColWidths(count);
  const scaled = widths.map(w => Math.max(5, Math.round((w / sum) * 100)));
  const diff = 100 - scaled.reduce((a, b) => a + b, 0);
  scaled[count - 1] = Math.max(5, scaled[count - 1] + diff);
  return scaled;
}

export function createDefaultCustomTable(rowCount = 3, colCount = 3): CustomTable {
  const rows: CustomTableCell[][] = [];
  for (let r = 0; r < rowCount; r++) {
    const row: CustomTableCell[] = [];
    for (let c = 0; c < colCount; c++) {
      row.push({
        text: r === 0 ? (c === 0 ? 'ลำดับ' : c === 1 ? 'รายการ' : `หัวข้อ ${c + 1}`) : '',
        align: r === 0 || c === 0 ? 'center' : 'left',
        bold: r === 0,
      });
    }
    rows.push(row);
  }
  return {
    widthPct: 100,
    align: 'center',
    fontPt: 14,
    compact: true,
    bordered: true,
    headerRow: true,
    colWidths: normalizeColWidths(colCount),
    rows,
  };
}

export function serializeCustomTableToken(table: CustomTable): string {
  const clean: CustomTable = {
    widthPct: Math.max(40, Math.min(100, Math.round(table.widthPct || 100))),
    align: table.align === 'left' || table.align === 'right' ? table.align : 'center',
    fontPt: Math.max(11, Math.min(18, Math.round(table.fontPt || 14))),
    compact: Boolean(table.compact),
    bordered: table.bordered !== false,
    headerRow: table.headerRow !== false,
    colWidths: normalizeColWidths(table.rows[0]?.length || 1, table.colWidths),
    rows: table.rows.map(row =>
      row.map(cell => {
        const out: CustomTableCell = {text: String(cell.text ?? '')};
        if (cell.colSpan && cell.colSpan > 1) out.colSpan = cell.colSpan;
        if (cell.rowSpan && cell.rowSpan > 1) out.rowSpan = cell.rowSpan;
        if (cell.align && cell.align !== 'left') out.align = cell.align;
        if (cell.bold) out.bold = true;
        if (cell.hidden) out.hidden = true;
        return out;
      }),
    ),
  };
  return `${TABLE_TOKEN_PREFIX}${JSON.stringify(clean)}${TABLE_TOKEN_SUFFIX}`;
}

export function parseCustomTableToken(line: string): CustomTable | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith(TABLE_TOKEN_PREFIX) || !trimmed.endsWith(TABLE_TOKEN_SUFFIX)) {
    return null;
  }
  try {
    const raw = JSON.parse(
      trimmed.slice(TABLE_TOKEN_PREFIX.length, trimmed.length - TABLE_TOKEN_SUFFIX.length),
    ) as Partial<CustomTable>;
    if (!Array.isArray(raw.rows) || raw.rows.length === 0 || !Array.isArray(raw.rows[0]) || raw.rows[0].length === 0) {
      return null;
    }
    const colCount = raw.rows[0].length;
    const rows = raw.rows.map(row =>
      Array.from({length: colCount}, (_, c) => {
        const cell = row[c] ?? {text: ''};
        return {
          text: String(cell.text ?? ''),
          colSpan: cell.colSpan && cell.colSpan > 1 ? Math.min(colCount - c, Math.floor(cell.colSpan)) : undefined,
          rowSpan: cell.rowSpan && cell.rowSpan > 1 ? Math.floor(cell.rowSpan) : undefined,
          align: cell.align === 'center' || cell.align === 'right' ? cell.align : 'left',
          bold: Boolean(cell.bold),
          hidden: Boolean(cell.hidden),
        } as CustomTableCell;
      }),
    );
    return {
      widthPct: Math.max(40, Math.min(100, Number(raw.widthPct) || 100)),
      align: raw.align === 'left' || raw.align === 'right' ? raw.align : 'center',
      fontPt: Math.max(11, Math.min(18, Number(raw.fontPt) || 14)),
      compact: Boolean(raw.compact),
      bordered: raw.bordered !== false,
      headerRow: raw.headerRow !== false,
      colWidths: normalizeColWidths(colCount, raw.colWidths),
      rows,
    };
  } catch {
    return null;
  }
}

export interface CustomTableTokenMatch {
  index: number;
  lineIndex: number;
  start: number;
  end: number;
  table: CustomTable;
}

export function findCustomTableTokens(text: string): CustomTableTokenMatch[] {
  const lines = text.split('\n');
  const matches: CustomTableTokenMatch[] = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const parsed = parseCustomTableToken(line);
    if (parsed) {
      matches.push({
        index: matches.length,
        lineIndex: i,
        start: offset,
        end: offset + line.length,
        table: parsed,
      });
    }
    offset += line.length + 1;
  }
  return matches;
}

export function mergeTableCells(
  table: CustomTable,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
): CustomTable {
  const top = Math.min(r1, r2);
  const bottom = Math.max(r1, r2);
  const left = Math.min(c1, c2);
  const right = Math.max(c1, c2);
  if (top === bottom && left === right) return table;

  const nextRows = table.rows.map(row => row.map(cell => ({...cell})));

  // First expand bounds if any existing merged cell partially overlaps the selection
  let minR = top;
  let maxR = bottom;
  let minC = left;
  let maxC = right;
  for (let r = 0; r < nextRows.length; r++) {
    for (let c = 0; c < nextRows[r].length; c++) {
      const cell = nextRows[r][c];
      if (cell.hidden) continue;
      const cs = cell.colSpan ?? 1;
      const rs = cell.rowSpan ?? 1;
      const cEnd = c + cs - 1;
      const rEnd = r + rs - 1;
      const overlaps = !(rEnd < minR || r > maxR || cEnd < minC || c > maxC);
      if (overlaps) {
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, rEnd);
        minC = Math.min(minC, c);
        maxC = Math.max(maxC, cEnd);
      }
    }
  }

  const parts: string[] = [];
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const cell = nextRows[r][c];
      if (!cell.hidden && cell.text.trim()) {
        parts.push(cell.text.trim());
      }
      if (r === minR && c === minC) {
        nextRows[r][c] = {
          ...cell,
          colSpan: maxC - minC + 1 > 1 ? maxC - minC + 1 : undefined,
          rowSpan: maxR - minR + 1 > 1 ? maxR - minR + 1 : undefined,
          hidden: false,
        };
      } else {
        nextRows[r][c] = {text: '', hidden: true};
      }
    }
  }
  nextRows[minR][minC].text = parts.join(' ');
  return {...table, rows: nextRows};
}

export function unmergeTableCell(table: CustomTable, r: number, c: number): CustomTable {
  const cell = table.rows[r]?.[c];
  if (!cell || cell.hidden) return table;
  const cs = cell.colSpan ?? 1;
  const rs = cell.rowSpan ?? 1;
  if (cs <= 1 && rs <= 1) return table;

  const nextRows = table.rows.map(row => row.map(item => ({...item})));
  for (let rr = r; rr < Math.min(nextRows.length, r + rs); rr++) {
    for (let cc = c; cc < Math.min(nextRows[rr].length, c + cs); cc++) {
      if (rr === r && cc === c) {
        nextRows[rr][cc] = {...nextRows[rr][cc], colSpan: undefined, rowSpan: undefined, hidden: false};
      } else {
        nextRows[rr][cc] = {text: '', align: 'left', bold: false, hidden: false};
      }
    }
  }
  return {...table, rows: nextRows};
}

export function addTableRow(table: CustomTable, afterRow?: number): CustomTable {
  const colCount = table.rows[0]?.length || 1;
  const idx = afterRow !== undefined ? Math.min(table.rows.length, Math.max(0, afterRow + 1)) : table.rows.length;
  const newRow: CustomTableCell[] = Array.from({length: colCount}, () => ({
    text: '',
    align: 'left',
  }));
  const nextRows = table.rows.map(row => row.map(c => ({...c})));
  // If inserting inside an existing rowSpan, extend the rowSpan and mark the inserted cell hidden
  if (idx < nextRows.length) {
    for (let r = 0; r < idx; r++) {
      for (let c = 0; c < colCount; c++) {
        const rs = nextRows[r][c].rowSpan ?? 1;
        const cs = nextRows[r][c].colSpan ?? 1;
        if (!nextRows[r][c].hidden && r + rs > idx) {
          nextRows[r][c].rowSpan = rs + 1;
          for (let cc = c; cc < c + cs; cc++) {
            newRow[cc] = {text: '', hidden: true};
          }
        }
      }
    }
  }
  nextRows.splice(idx, 0, newRow);
  return {...table, rows: nextRows};
}

export function removeTableRow(table: CustomTable, rowIndex: number): CustomTable {
  if (table.rows.length <= 1) return table;
  // Unmerge any cells spanning across rowIndex before deleting
  let current = table;
  for (let r = 0; r <= rowIndex; r++) {
    for (let c = 0; c < (current.rows[r]?.length ?? 0); c++) {
      const cell = current.rows[r][c];
      if (!cell.hidden && (cell.rowSpan ?? 1) > 1 && r + (cell.rowSpan ?? 1) > rowIndex) {
        current = unmergeTableCell(current, r, c);
      }
    }
  }
  const nextRows = current.rows.filter((_, idx) => idx !== rowIndex);
  return {...current, rows: nextRows};
}

export function addTableColumn(table: CustomTable, afterCol?: number): CustomTable {
  const colCount = table.rows[0]?.length || 1;
  if (colCount >= 12) return table;
  const idx = afterCol !== undefined ? Math.min(colCount, Math.max(0, afterCol + 1)) : colCount;
  const nextRows = table.rows.map((row, r) => {
    const copy = row.map(c => ({...c}));
    const newCell: CustomTableCell = {
      text: r === 0 ? `หัวข้อ ${colCount + 1}` : '',
      align: r === 0 ? 'center' : 'left',
      bold: r === 0,
    };
    copy.splice(idx, 0, newCell);
    return copy;
  });
  return {
    ...table,
    colWidths: normalizeColWidths(colCount + 1),
    rows: nextRows,
  };
}

export function removeTableColumn(table: CustomTable, colIndex: number): CustomTable {
  const colCount = table.rows[0]?.length || 1;
  if (colCount <= 1) return table;
  let current = table;
  for (let r = 0; r < current.rows.length; r++) {
    for (let c = 0; c <= colIndex; c++) {
      const cell = current.rows[r][c];
      if (!cell.hidden && (cell.colSpan ?? 1) > 1 && c + (cell.colSpan ?? 1) > colIndex) {
        current = unmergeTableCell(current, r, c);
      }
    }
  }
  const nextRows = current.rows.map(row => row.filter((_, idx) => idx !== colIndex));
  const nextWidths = current.colWidths.filter((_, idx) => idx !== colIndex);
  return {
    ...current,
    colWidths: normalizeColWidths(colCount - 1, nextWidths),
    rows: nextRows,
  };
}
