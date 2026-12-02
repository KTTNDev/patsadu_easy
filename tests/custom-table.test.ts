import {describe, expect, it} from 'vitest';
import {
  addTableColumn,
  addTableRow,
  createDefaultCustomTable,
  findCustomTableTokens,
  mergeTableCells,
  parseCustomTableToken,
  serializeCustomTableToken,
  unmergeTableCell,
} from '../src/lib/custom-table';
import {newDraft} from '../src/lib/document';
import {documentHtml} from '../src/lib/render-document';

describe('Core Custom Table (Merge, Resize, Compact, Render)', () => {
  it('merges and unmerges cells cleanly and round-trips through token serialization', () => {
    let t = createDefaultCustomTable(3, 3);
    t.widthPct = 75;
    t.fontPt = 13;
    t.compact = true;
    t.colWidths = [15, 55, 30];
    t.rows[1][0].text = '1';
    t.rows[1][1].text = 'รายการแรก';
    t.rows[1][2].text = '500';

    const merged = mergeTableCells(t, 1, 1, 2, 2);
    expect(merged.rows[1][1].colSpan).toBe(2);
    expect(merged.rows[1][1].rowSpan).toBe(2);
    expect(merged.rows[1][2].hidden).toBe(true);
    expect(merged.rows[2][1].hidden).toBe(true);
    expect(merged.rows[2][2].hidden).toBe(true);

    const token = serializeCustomTableToken(merged);
    const parsed = parseCustomTableToken(token);
    expect(parsed).not.toBeNull();
    expect(parsed?.widthPct).toBe(75);
    expect(parsed?.fontPt).toBe(13);
    expect(parsed?.rows[1][1].colSpan).toBe(2);
    expect(parsed?.rows[1][1].rowSpan).toBe(2);

    const unmerged = unmergeTableCell(parsed!, 1, 1);
    expect(unmerged.rows[1][1].colSpan).toBeUndefined();
    expect(unmerged.rows[1][1].rowSpan).toBeUndefined();
    expect(unmerged.rows[2][2].hidden).toBe(false);
  });

  it('adds rows/columns and renders custom table HTML in Core documentHtml', () => {
    let t = createDefaultCustomTable(2, 2);
    t = addTableRow(t, 1);
    t = addTableColumn(t, 1);
    t.widthPct = 80;
    t.fontPt = 14;
    t = mergeTableCells(t, 0, 1, 0, 2);

    const token = serializeCustomTableToken(t);
    const body = `ข้อความนำหน้า\n${token}\nข้อความต่อท้าย`;
    const found = findCustomTableTokens(body);
    expect(found).toHaveLength(1);

    const draft = {...newDraft('internal'), body};
    const html = documentHtml(draft, {garuda: '', regular: '', bold: '', routingStamp: '', copyMark: ''});
    expect(html).toContain('custom-table-compact');
    expect(html).toContain('width:80%');
    expect(html).toContain('font-size:14pt');
    expect(html).toContain('colspan="2"');
  });
});
