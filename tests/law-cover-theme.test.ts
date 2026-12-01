import {describe, expect, it} from 'vitest';
import {
  classifyLegalHierarchy,
  formatLawCitation,
  normalizeSearchText,
  toArabicDigits,
} from '@/components/laws/law-cover-theme';
import type {LegalRecord} from '@/lib/legal';

function makeLaw(partial: Partial<LegalRecord>): LegalRecord {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    title: 'กฎหมายทดสอบ',
    url: '',
    section: '',
    notes: '',
    category: 'งานสารบรรณ',
    tags: '',
    year: '',
    status: 'current',
    parentId: '',
    relationship: 'related',
    highlight: '',
    page: 1,
    driveFileId: '',
    driveHash: '',
    fileName: null,
    updatedAt: '2026-11-30T00:00:00Z',
    ...partial,
  };
}

describe('Phase 22: Law Library eBook Cover Theme & Citation Helpers', () => {
  it('classifies legal hierarchy into the 4 semantic cover palettes', () => {
    const act = classifyLegalHierarchy(makeLaw({title: 'พระราชบัญญัติจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. 2560'}));
    expect(act.kind).toBe('act');
    expect(act.bg).toBe('#05386B');

    const reg = classifyLegalHierarchy(makeLaw({title: 'ระเบียบกระทรวงมหาดไทยว่าด้วยการรับเงิน พ.ศ. 2566'}));
    expect(reg.kind).toBe('regulation');
    expect(reg.bg).toBe('#134E4A');

    const ann = classifyLegalHierarchy(makeLaw({title: 'ประกาศคณะกรรมการนโยบายการจัดซื้อจัดจ้าง'}));
    expect(ann.kind).toBe('announcement');
    expect(ann.bg).toBe('#FFFFFF');
    expect(ann.topAccent).toBe('#05386B');

    const circ = classifyLegalHierarchy(makeLaw({title: 'หนังสือซักซ้อมแนวทางปฏิบัติ ว 123', relationship: 'guidance'}));
    expect(circ.kind).toBe('circular');
    expect(circ.bg).toBe('#1E293B');
  });

  it('converts Thai numerals to Arabic digits for UI chrome and search normalization', () => {
    expect(toArabicDigits('พ.ศ. ๒๕๖๖')).toBe('พ.ศ. 2566');
    expect(normalizeSearchText('  มาตรา ๑๒  ')).toBe('มาตรา 12');
  });

  it('formats standard Thai legal citation without duplicating the year', () => {
    const withYearInTitle = makeLaw({
      title: 'ระเบียบกระทรวงการคลัง พ.ศ. 2560',
      year: '2560',
      section: 'ข้อ 79',
    });
    expect(formatLawCitation(withYearInTitle)).toBe('ระเบียบกระทรวงการคลัง พ.ศ. 2560 ข้อ 79');

    const withoutYearInTitle = makeLaw({
      title: 'พระราชบัญญัติเทศบาล',
      year: '2496',
      section: 'มาตรา 48',
    });
    expect(formatLawCitation(withoutYearInTitle)).toBe('พระราชบัญญัติเทศบาล พ.ศ. 2496 มาตรา 48');
  });
});
