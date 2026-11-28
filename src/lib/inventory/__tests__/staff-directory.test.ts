import {describe, expect, it} from 'vitest';
import {createEmptyInventoryState} from '../fifo-engine';
import {
  createStaffMember,
  deleteOrDeactivateStaffMember,
  incrementStaffUsage,
  listActiveStaffSorted,
  updateStaffMember,
} from '../mobile-service';

describe('Phase 10 StaffDirectory CRUD & Auto-Ranking', () => {
  it('creates staff, auto-ranks by usageCount DESC, updates position/subUnit, and soft-deactivates used staff', () => {
    let state = createEmptyInventoryState();

    const s1 = createStaffMember(state, {
      fullName: 'นางสาวณกัญญา ดีเบา',
      nickname: 'พี่ณกัญญา',
      position: 'ผู้ช่วยนักพัฒนาชุมชน',
      subUnit: 'กองสวัสดิการสังคม',
      usageCount: 1,
    });
    state = s1.state;

    const s2 = createStaffMember(state, {
      fullName: 'นายธนพล ใจดี',
      nickname: 'น้องธนพล',
      position: 'เจ้าพนักงานธุรการ',
      subUnit: 'งานธุรการ',
      usageCount: 0,
    });
    state = s2.state;

    // Increment s2 usage 3 times -> s2 must now rank #1 ahead of s1!
    state = incrementStaffUsage(state, [{id: s2.staff.id}]);
    state = incrementStaffUsage(state, [{id: s2.staff.id}]);
    state = incrementStaffUsage(state, [{fullName: 'นายธนพล ใจดี'}]);

    const ranked = listActiveStaffSorted(state.staffDirectory);
    expect(ranked[0].id).toBe(s2.staff.id);
    expect(ranked[0].usageCount).toBe(3);
    expect(ranked[1].id).toBe(s1.staff.id);

    // Update position & subUnit
    const updated = updateStaffMember(state, s2.staff.id, {
      position: 'เจ้าพนักงานธุรการชำนาญงาน',
      subUnit: 'ฝ่ายสังคมสงเคราะห์',
    });
    state = updated.state;
    expect(updated.staff.position).toBe('เจ้าพนักงานธุรการชำนาญงาน');
    expect(updated.staff.subUnit).toBe('ฝ่ายสังคมสงเคราะห์');

    // Deleting a staff member with usageCount > 0 MUST soft-deactivate (`isActive: false`)
    const deactivated = deleteOrDeactivateStaffMember(state, s2.staff.id);
    expect(deactivated.action).toBe('DEACTIVATED');
    expect(listActiveStaffSorted(deactivated.state.staffDirectory).map(s => s.id)).toEqual([
      s1.staff.id,
    ]);
    state = deactivated.state;

    // Deleting a brand-new unused staff member permanently removes it
    const s3 = createStaffMember(state, {
      fullName: 'นางสาวทดสอบ ลบถาวร',
      position: 'ลูกจ้างชั่วคราว',
      usageCount: 0,
    });
    const deleted = deleteOrDeactivateStaffMember(s3.state, s3.staff.id);
    expect(deleted.action).toBe('DELETED');
    expect(deleted.state.staffDirectory.some(s => s.id === s3.staff.id)).toBe(false);
  });
});
