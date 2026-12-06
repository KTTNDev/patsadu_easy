import {describe, expect, it} from 'vitest';
import {
  AiExtractedProcurementSchema,
  buildStoredCaseFromExtraction,
} from '../ai-extract';
import {emptyMaster} from '../workspace/model';

describe('AI Procurement Extraction', () => {
  it('parses and normalizes Gemini JSON output into a valid StoredCase with auto-classified external files', () => {
    const parsed = AiExtractedProcurementSchema.parse({
      procurementType: 'BUY',
      projectTitleShort: 'จัดซื้อวัสดุสำหรับจัดทำดอกไม้จันทน์',
      purposeText: 'เพื่อใช้ในการจัดกิจกรรมถวายความอาลัย',
      deliveryDays: 5,
      fiscalYearBE: 2570,
      budgetCategoryGroup: 'ค่าวัสดุ',
      vendor: {
        shopName: 'ร้านดินสอสี',
        contactPersonName: 'นายณัฐวิทย์ แซ่ลิ้ม',
        taxId: '1-8399-00123-45-6',
        address: 'อ.เมือง จ.ภูเก็ต',
        phone: '076-123456',
        isVatRegistered: true,
        isSmeRegistered: true,
      },
      items: [
        {description: 'เทียน', quantity: 60, unit: 'ห่อ', unitPrice: 40},
        {description: 'กลีบดอก', quantity: 14, unit: 'กิโลกรัม', unitPrice: 190},
      ],
      dates: {
        quoteDate: '2026-10-30',
        requestDate: '2026-10-30',
        deliveryDate: '2026-11-06',
      },
      fileClassifications: [
        {fileIndex: 0, slotId: '4.2', label: 'ใบเสนอราคาร้านดินสอสี'},
        {fileIndex: 1, slotId: '11.5', label: 'ใบทะเบียนพาณิชย์ + SME'},
      ],
      confidenceNotes: [],
    });

    expect(parsed.vendor.taxId).toBe('1839900123456');

    const stored = buildStoredCaseFromExtraction(parsed, emptyMaster(), [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'quote.pdf',
        originalName: 'quote.pdf',
        label: '',
        pages: 1,
        bytes: 12000,
        uploadedAt: '2026-10-30T00:00:00Z',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'vendor.pdf',
        originalName: 'vendor.pdf',
        label: '',
        pages: 2,
        bytes: 24000,
        uploadedAt: '2026-10-30T00:00:00Z',
      },
    ]);

    expect(stored.caseInput.projectTitleShort).toBe('จัดซื้อวัสดุสำหรับจัดทำดอกไม้จันทน์');
    expect(stored.caseInput.items).toHaveLength(2);
    expect(stored.caseInput.vendor.shopName).toBe('ร้านดินสอสี');
    expect(stored.caseInput.vendor.taxId).toBe('1839900123456');
    expect(stored.caseInput.docs.doc1_approvePrinciple.date).toBe('2026-10-30');
    expect(stored.tracker.workMonth).toBe('2026-10');
    expect(stored.externalFiles).toHaveLength(2);
    expect(stored.externalFiles[0].slotId).toBe('4.2');
    expect(stored.externalFiles[1].slotId).toBe('11.5');
  });
});
