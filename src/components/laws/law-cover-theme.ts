import type {LegalRecord} from '@/lib/legal';

export type LegalHierarchyKind = 'act' | 'regulation' | 'announcement' | 'circular';

export interface LawCoverStyle {
  kind: LegalHierarchyKind;
  badgeLabel: string;
  bg: string;
  text: string;
  border: string;
  topAccent?: string;
  pillBg: string;
  pillText: string;
  footerText: string;
}

export function toArabicDigits(value: string | number): string {
  return String(value).replace(/[๐-๙]/g, ch => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)));
}

export function normalizeSearchText(value: string): string {
  return toArabicDigits(value).toLowerCase().trim();
}

export function classifyLegalHierarchy(record: Pick<LegalRecord, 'title' | 'category' | 'relationship'>): LawCoverStyle {
  const hay = `${record.title} ${record.category}`.toLowerCase();

  if (
    hay.includes('พระราชบัญญัติ') ||
    hay.includes('พ.ร.บ.') ||
    hay.includes('พระราชกำหนด') ||
    hay.includes('พ.ร.ก.') ||
    hay.includes('พระราชกฤษฎีกา') ||
    hay.includes('รัฐธรรมนูญ')
  ) {
    return {
      kind: 'act',
      badgeLabel: 'พ.ร.บ.',
      bg: '#05386B',
      text: '#FFFFFF',
      border: '#042B52',
      pillBg: 'rgba(255, 255, 255, 0.16)',
      pillText: '#F8FAFC',
      footerText: 'rgba(241, 245, 249, 0.82)',
    };
  }

  if (
    hay.includes('กฎกระทรวง') ||
    hay.includes('ระเบียบ') ||
    hay.includes('ข้อบังคับ')
  ) {
    return {
      kind: 'regulation',
      badgeLabel: hay.includes('กฎกระทรวง') ? 'กฎกระทรวง' : 'ระเบียบ',
      bg: '#134E4A',
      text: '#FFFFFF',
      border: '#0F3D3A',
      pillBg: 'rgba(255, 255, 255, 0.16)',
      pillText: '#F0FDFA',
      footerText: 'rgba(204, 251, 241, 0.85)',
    };
  }

  if (
    record.relationship === 'notice' ||
    hay.includes('ประกาศ') ||
    hay.includes('ข้อบัญญัติ') ||
    hay.includes('เทศบัญญัติ') ||
    hay.includes('คำสั่ง')
  ) {
    return {
      kind: 'announcement',
      badgeLabel: hay.includes('คำสั่ง') ? 'คำสั่ง' : hay.includes('บัญญัติ') ? 'ข้อบัญญัติ' : 'ประกาศ',
      bg: '#FFFFFF',
      text: '#0F172A',
      border: '#CBD5E1',
      topAccent: '#05386B',
      pillBg: '#EFF6FF',
      pillText: '#05386B',
      footerText: '#475569',
    };
  }

  return {
    kind: 'circular',
    badgeLabel: record.relationship === 'guidance' || hay.includes('ซักซ้อม') || hay.includes('ว ') || hay.includes('ว.') ? 'หนังสือเวียน' : 'แนวทาง',
    bg: '#1E293B',
    text: '#FFFFFF',
    border: '#0F172A',
    pillBg: 'rgba(255, 255, 255, 0.14)',
    pillText: '#E2E8F0',
    footerText: 'rgba(203, 213, 225, 0.85)',
  };
}

export function formatLawCitation(record: LegalRecord): string {
  const parts = [record.title.trim()];
  if (record.year?.trim()) {
    const y = record.year.trim();
    if (!record.title.includes(y)) {
      parts.push(`พ.ศ. ${y}`);
    }
  }
  if (record.section?.trim()) {
    parts.push(record.section.trim());
  }
  return parts.join(' ');
}
