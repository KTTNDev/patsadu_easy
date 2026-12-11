import JSZip from 'jszip';
import {describe, expect, it} from 'vitest';
import {documentSchema, isLandscapeDraft} from '../../document';
import {documentHtml} from '../../render-document';
import type {AssetItem} from '../types';
import {
  buildAnnualAssetAuditMemoDraft,
  buildAssetRegisterCoreDraft,
  summarizeAssetsForAnnualAudit,
} from '../asset-audit-report';
import {buildAnnualAssetAuditXlsx} from '../asset-audit-xlsx';

const sampleAssets: AssetItem[] = [
  {
    id: 'a1',
    assetCode: 'ฉล.011-51-0004',
    name: 'รถสองแถว (ฮีโน่)',
    brandModel: 'ฮีโน่',
    acquiredDate: '2008-03-28',
    acquisitionDate: '2008-03-28',
    acquisitionCost: 1176000,
    acquisitionPrice: 1176000,
    assignedLocation: 'กองสวัสดิการสังคม',
    storageLocation: 'กองสวัสดิการสังคม',
    custodianName: 'นายคะแนน',
    condition: 'GOOD',
    conditionStatus: 'AVAILABLE',
    categoryCode: 'ครุภัณฑ์ยานพาหนะและขนส่ง',
    note: 'วิธีการได้มา: สอบราคา | ทะเบียน: 40-0304',
    locationHistory: [],
    isArchived: false,
    updatedAt: '2026-12-10T00:00:00.000Z',
  },
  {
    id: 'a2',
    assetCode: 'ฉล.401-59-0588',
    name: 'เก้าอี้พลาสติก',
    brandModel: '',
    acquiredDate: '2016-02-01',
    acquisitionDate: '2016-02-01',
    acquisitionCost: 199.99,
    acquisitionPrice: 199.99,
    assignedLocation: 'ชมรมผู้สูงอายุ',
    storageLocation: 'ชมรมผู้สูงอายุ',
    custodianName: 'ชมรมผู้สูงอายุ',
    condition: 'UNSERVICEABLE_DISPOSE',
    conditionStatus: 'MAINTENANCE',
    categoryCode: 'ครุภัณฑ์สำนักงาน',
    note: 'ชำรุด (ตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. 2569)',
    locationHistory: [],
    isArchived: false,
    updatedAt: '2026-12-10T00:00:00.000Z',
  },
  {
    id: 'a3',
    assetCode: 'ฉล.432-60-0040',
    name: 'พัดลมอุตสาหกรรมขาเดียว',
    brandModel: '',
    acquiredDate: '2017-02-14',
    acquisitionDate: '2017-02-14',
    acquisitionCost: 3359,
    acquisitionPrice: 3359,
    assignedLocation: 'กองสวัสดิการสังคม',
    storageLocation: 'กองสวัสดิการสังคม',
    custodianName: 'กองสวัสดิการสังคม',
    condition: 'DAMAGED_REPAIRABLE',
    conditionStatus: 'MAINTENANCE',
    categoryCode: 'ครุภัณฑ์สำนักงาน',
    note: 'ชำรุด',
    locationHistory: [],
    isArchived: false,
    updatedAt: '2026-12-10T00:00:00.000Z',
  },
];

describe('Annual Asset Audit, Damage Write-Off, Core Drafts & Multi-Sheet Excel', () => {
  it('summarizes good, damaged, and category totals accurately', () => {
    const s = summarizeAssetsForAnnualAudit(sampleAssets);
    expect(s.totalCount).toBe(3);
    expect(s.goodCount).toBe(1);
    expect(s.damagedCount).toBe(2);
    expect(s.goodValue).toBe(1176000);
    expect(s.damagedValue).toBe(3558.99);
    expect(s.totalValue).toBe(1179558.99);
    expect(s.byCategory).toHaveLength(2);
  });

  it('builds valid Core Drafts for audit memo, ob ให้คลัง register, and ชำรุด register', () => {
    const cfg = {
      fiscalYearBE: 2569,
      memoNo: 'ภก 52906/1323',
      memoDate: '2026-10-29',
      orderNo: '1848/2569',
      orderDate: '2026-09-21',
      deadlineDate: '2026-11-02',
    };
    const memo = buildAnnualAssetAuditMemoDraft(sampleAssets, cfg);
    expect(() => documentSchema.parse(memo)).not.toThrow();
    expect(memo.type).toBe('internal');
    expect(memo.bodyMode).toBe('structured');
    expect(memo.sectionHeadings).toBe(true);
    expect(memo.subject).toContain('๒๕๖๙');
    expect(memo.background).toContain('๑๘๔๘/๒๕๖๙');
    expect(memo.facts).toContain('[[TABLE:');
    expect(memo.signer).toBe('นางอรวรรณ สุขเลี้ยง');
    expect(memo.proposers).toHaveLength(2);

    const goodDoc = buildAssetRegisterCoreDraft(sampleAssets, cfg, 'GOOD');
    expect(() => documentSchema.parse(goodDoc)).not.toThrow();
    expect(goodDoc.layout).toBe('asset-register-landscape');
    expect(isLandscapeDraft(goodDoc)).toBe(true);
    expect(goodDoc.body).toContain('รถสองแถว');
    expect(goodDoc.body).toContain('วิธีการได้มา');
    expect(goodDoc.body).toContain('๔๐-๐๓๐๔');

    const dummyAssets = {regular: '', bold: '', garuda: '', routingStamp: '', copyMark: ''};
    const goodHtml = documentHtml(goodDoc, dummyAssets);
    expect(goodHtml).toContain('size:A4 landscape');
    expect(goodHtml).toContain('asset-register-12');
    expect(goodHtml).toContain('data-repeat-header="true"');
    expect(goodHtml).toContain('asset-register-sign-table');
    expect(goodHtml).toContain('ประธานกรรมการ');

    const dmgDoc = buildAssetRegisterCoreDraft(sampleAssets, cfg, 'DAMAGED');
    expect(() => documentSchema.parse(dmgDoc)).not.toThrow();
    expect(dmgDoc.layout).toBe('asset-register-landscape');
    expect(isLandscapeDraft(dmgDoc)).toBe(true);
    expect(dmgDoc.body).toContain('เก้าอี้พลาสติก');
    expect(dmgDoc.body).toContain('พัดลมอุตสาหกรรมขาเดียว');

    const dmgHtml = documentHtml(dmgDoc, dummyAssets);
    expect(dmgHtml).toContain('size:A4 landscape');
    expect(dmgHtml).toContain('asset-register-8');
    expect(dmgHtml).toContain('asset-register-sign-table');
  });

  it('generates a valid 4-sheet .xlsx workbook matching ob ให้คลัง & ชำรุด structure', async () => {
    const buf = await buildAnnualAssetAuditXlsx(sampleAssets, {fiscalYearBE: 2569});
    const zip = await JSZip.loadAsync(buf);
    const wbXml = await zip.file('xl/workbook.xml')!.async('string');
    expect(wbXml).toContain('สรุปยอดตรวจสอบประจำปี');
    expect(wbXml).toContain('ob ให้คลัง');
    expect(wbXml).toContain('ชำรุด');
    expect(wbXml).toContain('ทะเบียนทั้งหมด');
    const sheet3 = await zip.file('xl/worksheets/sheet3.xml')!.async('string');
    expect(sheet3).toContain('ฉล.401-59-0588');
    expect(sheet3).toContain('ฉล.432-60-0040');
    expect(sheet3).toContain('นางอรวรรณ สุขเลี้ยง');
  });
});
