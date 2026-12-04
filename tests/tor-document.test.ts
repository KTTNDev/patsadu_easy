import {describe, expect, it} from 'vitest';
import {documentSchema, newDraft} from '../src/lib/document';
import {documentHtml} from '../src/lib/render-document';
import {numberToThaiBahtText} from '../src/lib/tor-defaults';

const mockAssets = {
  regular: '',
  bold: '',
  garuda: '',
  routingStamp: '',
  copyMark: '',
};

describe('Core TOR Draft Document (ร่าง TOR 10 หัวข้อ + ลายเซ็นรับรองทุกหน้า)', () => {
  it('converts Thai/Arabic currency strings to Thai Baht text accurately', () => {
    expect(numberToThaiBahtText('129,845.00')).toBe('หนึ่งแสนสองหมื่นเก้าพันแปดร้อยสี่สิบห้าบาทถ้วน');
    expect(numberToThaiBahtText('๑๒๙,๘๔๕.๐๐')).toBe('หนึ่งแสนสองหมื่นเก้าพันแปดร้อยสี่สิบห้าบาทถ้วน');
    expect(numberToThaiBahtText('44,237,673.89')).toBe(
      'สี่สิบสี่ล้านสองแสนสามหมื่นเจ็ดพันหกร้อยเจ็ดสิบสามบาทแปดสิบเก้าสตางค์',
    );
    expect(numberToThaiBahtText('100.21')).toBe('หนึ่งร้อยบาทยี่สิบเอ็ดสตางค์');
  });

  it('renders all 10 sections, divider, variable substitutions, and repeated per-page signers', () => {
    const base = newDraft('tor');
    const draft = documentSchema.parse({
      ...base,
      numeralStyle: 'original',
      subject: 'พัสดุสำหรับงานจัดจ้างเหมากั้นห้องเก็บของกองสวัสดิการ โดยวิธีเฉพาะเจาะจง',
      torDoc: {
        ...base.torDoc,
        background: 'เนื่องจากกองสวัสดิการสังคม เทศบาลตำบลฉลอง มีความประสงค์ดำเนินการกั้นห้อง',
        objectives: '2.1 เพื่อปรับปรุงและกั้นพื้นที่ห้องเก็บของ\n2.2 เพื่อจัดให้มีสถานที่รองรับกิจกรรม',
        specDetail: '4.1.1 งานจัดจ้างเหมากั้นห้องเก็บของกองสวัสดิการ จำนวน 1 ห้อง',
        specialConditions: '4.2.1 ผู้รับจ้างต้องตรวจสอบรายละเอียดวัสดุอุปกรณ์',
        deliveryDays: '90',
        contractKind: 'จ้าง',
        evaluationCriteria: 'เกณฑ์ราคา',
        budgetAmount: '129,845.00',
        budgetAmountText: 'หนึ่งแสนสองหมื่นเก้าพันแปดร้อยสี่สิบห้าบาทถ้วน',
        penaltyUnit: 'รายวัน',
        penaltyRate: '0.10',
        penaltyTarget: 'งานจ้าง',
        penaltyMinPerDay: '100.00',
        warrantyTerms: 'ไม่มี',
        signers: [
          {name: 'นายกิตติศักดิ์ ภิรมย์', role: 'ประธานกรรมการ', position: 'ผู้อำนวยการกองช่าง'},
          {name: 'นายนรพงศ์ ทองคง', role: 'กรรมการ', position: ''},
          {name: 'นายนพพงษ์ จิตหาญ', role: 'กรรมการและเลขานุการ', position: ''},
        ],
      },
    });

    const html = documentHtml(draft, mockAssets);
    expect(html).toContain('ขอบเขตของงานหรือรายละเอียดคุณลักษณะเฉพาะของ');
    expect(html).toContain('พัสดุสำหรับงานจัดจ้างเหมากั้นห้องเก็บของกองสวัสดิการ โดยวิธีเฉพาะเจาะจง');
    expect(html).toContain('*******************');
    expect(html).toContain('1. ความเป็นมา');
    expect(html).toContain('2. วัตถุประสงค์');
    expect(html).toContain('3. คุณสมบัติของผู้ยื่นราคา');
    expect(html).toContain('3.10 ผู้ยื่นข้อเสนอที่ยื่นข้อเสนอในรูปแบบของ');
    expect(html).toContain('4. รายละเอียดคุณลักษณะเฉพาะของพัสดุที่จะดำเนินการจัดซื้อหรือขอบเขตของงาน');
    expect(html).toContain('4.1 รายละเอียดคุณลักษณะเฉพาะ');
    expect(html).toContain('4.2 เงื่อนไขเฉพาะ');
    expect(html).toContain('5. กำหนดเวลาส่งมอบพัสดุ/งาน');
    expect(html).toContain('กำหนดส่งมอบงานภายใน 90 วัน นับถัดจากวันลงนามในสัญญา จ้าง');
    expect(html).toContain('6. หลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ');
    expect(html).toContain('โดยคำนึงถึงเกณฑ์ราคา');
    expect(html).toContain('7. วงเงินงบประมาณ/วงเงินที่ได้รับจัดสรร');
    expect(html).toContain('จำนวน 129,845.00 บาท (หนึ่งแสนสองหมื่นเก้าพันแปดร้อยสี่สิบห้าบาทถ้วน)');
    expect(html).toContain('8. งวดงานและการจ่ายเงิน');
    expect(html).toContain('9. อัตราค่าปรับ');
    expect(html).toContain('ร้อยละ 0.10 ของราคางานจ้างทั้งหมด แต่ต้องไม่ต่ำกว่าวันละ 100.00 บาท');
    expect(html).toContain('10. การกำหนดระยะเวลารับประกันความชำรุดบกพร่อง');
    expect(html).toContain('tor-page-footer tor-cols-3');
    expect(html).toContain('นายกิตติศักดิ์ ภิรมย์');
    expect(html).toContain('ประธานกรรมการ');
    expect(html).toContain('tor-document');
  });

  it('supports custom full-sentence override on sections 5, 6, 7, and 9', () => {
    const base = newDraft('tor');
    const draft = documentSchema.parse({
      ...base,
      numeralStyle: 'original',
      subject: 'ทดสอบแก้ประโยคเอง',
      torDoc: {
        ...base.torDoc,
        deliveryCustomText: 'ส่งมอบภายใน 30 วันตามใบสั่งซื้อ',
        budgetCustomText: 'วงเงินไม่เกิน 50,000 บาท',
      },
    });
    const html = documentHtml(draft, mockAssets);
    expect(html).toContain('ส่งมอบภายใน 30 วันตามใบสั่งซื้อ');
    expect(html).toContain('วงเงินไม่เกิน 50,000 บาท');
  });
});
