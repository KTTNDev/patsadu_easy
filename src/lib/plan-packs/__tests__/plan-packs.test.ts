import {describe, expect, it} from 'vitest';
import {documentSchema, isLandscapeDraft} from '../../document';
import {documentHtml} from '../../render-document';
import {mapPlanPackToCoreDrafts} from '../core-mapper';
import {createDefaultPlanPack, planPackTotalBudget} from '../schema';

const dummyAssets = {regular: '', bold: '', garuda: '', routingStamp: '', copyMark: ''};

describe('Plan Packs (บันทึกข้อความ + แบบ ผ.02/ผ.03)', () => {
  it('maps เพิ่มเติม (ข้อ 22) + แบบ ผ.03 into 2 synchronized valid Core drafts', () => {
    const stored = createDefaultPlanPack('pack-add-p03');
    stored.packInput.actionMode = 'add';
    stored.packInput.formKind = 'p03';
    stored.packInput.roundNo = '1/2570';
    stored.packInput.signer = 'นางกุลวดี ส่งแสง';
    stored.packInput.items[0]!.current.name = 'จัดซื้อชุดเครื่องขยายเสียงเคลื่อนที่พร้อมไมโครโฟนไร้สาย';
    stored.packInput.items[0]!.current.y5 = '25000';
    stored.packInput.items[0]!.reason = 'เครื่องเดิมชำรุดเสื่อมสภาพ ไม่สามารถใช้งานลงพื้นที่ชุมชนได้';
    stored.packInput.items[0]!.fundingOrNote = 'งบประมาณรายจ่ายประจำปี 2570';

    expect(planPackTotalBudget(stored.packInput)).toBe(25000);

    const {memo, form} = mapPlanPackToCoreDrafts(stored);
    expect(() => documentSchema.parse(memo)).not.toThrow();
    expect(() => documentSchema.parse(form)).not.toThrow();

    expect(memo.type).toBe('internal');
    expect(isLandscapeDraft(memo)).toBe(false);
    expect(memo.subject).toContain('เพิ่มเติม');
    expect(memo.subject).toContain('๑/๒๕๗๐');
    expect(memo.body).toContain('ข้อ ๒๒');
    expect(memo.body).toContain('แหล่งเงิน');
    expect(memo.body).toContain('จัดซื้อชุดเครื่องขยายเสียงเคลื่อนที่พร้อมไมโครโฟนไร้สาย');
    expect(memo.body).toContain('แบบ ผ.๐๓');
    expect(memo.planPackSource).toEqual({packId: 'pack-add-p03', docRole: 'memo'});

    expect(form.type).toBe('plan');
    expect(isLandscapeDraft(form)).toBe(true);
    expect(form.planDoc.formKind).toBe('p03');
    expect(form.planDoc.actionMode).toBe('add');
    expect(form.planDoc.items[0]!.current.name).toBe('จัดซื้อชุดเครื่องขยายเสียงเคลื่อนที่พร้อมไมโครโฟนไร้สาย');
    expect(form.planPackSource).toEqual({packId: 'pack-add-p03', docRole: 'form'});

    const formHtml = documentHtml(form, dummyAssets);
    expect(formHtml).toContain('size:A4 landscape');
    expect(formHtml).toContain('แบบ ผ.๐๓');
  });

  it('maps เปลี่ยนแปลง (ข้อ 22/1) and แก้ไข (ข้อ 21) with exact legal clauses and หมายเหตุ column', () => {
    const changePack = createDefaultPlanPack('pack-change-p02');
    changePack.packInput.formKind = 'p02';
    changePack.packInput.actionMode = 'change';
    changePack.packInput.items[0]!.current.name = 'โครงการพัฒนาคุณภาพชีวิตผู้สูงอายุ';
    changePack.packInput.items[0]!.reason = 'ปรับเพิ่มกลุ่มเป้าหมายผู้สูงอายุในตำบลฉลอง';
    changePack.packInput.items[0]!.fundingOrNote = 'ปรับเพิ่มงบประมาณ';
    const {memo: memoChange, form: formChange} = mapPlanPackToCoreDrafts(changePack);
    expect(memoChange.body).toContain('ข้อ ๒๒/๑');
    expect(memoChange.body).toContain('หมายเหตุ');
    expect(memoChange.body).toContain('โครงการบริการสาธารณะ จำนวน ๑ โครงการ');
    expect(formChange.planDoc.actionMode).toBe('change');

    const editPack = createDefaultPlanPack('pack-edit-p02');
    editPack.packInput.formKind = 'p02';
    editPack.packInput.actionMode = 'edit';
    editPack.packInput.items[0]!.current.name = 'โครงการศูนย์ช่วยเหลือสังคมตำบลฉลอง';
    editPack.packInput.items[0]!.reason = 'แก้ไขคำผิดชื่อโครงการและย้ายยุทธศาสตร์ให้ถูกต้อง';
    const {memo: memoEdit, form: formEdit} = mapPlanPackToCoreDrafts(editPack);
    expect(memoEdit.body).toContain('ข้อ ๒๑');
    expect(memoEdit.body).toContain('อำนาจของผู้บริหารท้องถิ่น');
    expect(formEdit.planDoc.actionMode).toBe('edit');
  });
});
