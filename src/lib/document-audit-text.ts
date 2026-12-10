import type {Draft} from './document';
import {
  formatBudgetCell,
  parseBudgetCell,
  planActionLabel,
} from './plan-defaults';
import {
  formatTorBudgetText,
  formatTorDeliveryText,
  formatTorEvaluationText,
  formatTorPenaltyText,
} from './tor-defaults';

/**
 * Produces a clean, compact plain-text digest of ANY Core Draft (including TOR 10-clause
 * and Local Development Plan ผ.02/ผ.03 tables) suitable for both offline checks and Gemini AI auditing.
 */
export function buildDraftAuditDigest(d: Draft, maxChars = 4500): string {
  const parts: string[] = [];

  if (d.type === 'tor') {
    const t = d.torDoc;
    if (t.headingPrefix.trim()) parts.push(`หัวเรื่อง: ${t.headingPrefix.trim()}`);
    if (d.subject.trim()) parts.push(`ชื่องาน/พัสดุ: ${d.subject.trim()}`);
    if (t.background.trim()) parts.push(`1. ความเป็นมา: ${t.background.trim()}`);
    if (t.objectives.trim()) parts.push(`2. วัตถุประสงค์: ${t.objectives.trim()}`);
    if (t.qualifications.trim()) parts.push(`3. คุณสมบัติ: ${t.qualifications.trim()}`);
    if (t.specDetail.trim()) parts.push(`4.1 คุณลักษณะเฉพาะ: ${t.specDetail.trim()}`);
    if (t.specialConditions.trim()) parts.push(`4.2 เงื่อนไขเฉพาะ: ${t.specialConditions.trim()}`);
    parts.push(`5. กำหนดส่งมอบ: ${formatTorDeliveryText(t)}`);
    parts.push(`6. หลักเกณฑ์พิจารณา: ${formatTorEvaluationText(t)}`);
    parts.push(`7. วงเงินงบประมาณ: ${formatTorBudgetText(t)}`);
    if (t.paymentTerms.trim()) parts.push(`8. การจ่ายเงิน: ${t.paymentTerms.trim()}`);
    parts.push(`9. ค่าปรับ: ${formatTorPenaltyText(t)}`);
    if (t.warrantyTerms.trim()) parts.push(`10. การรับประกัน: ${t.warrantyTerms.trim()}`);
    if (t.signers.length > 0) {
      parts.push(
        `ผู้ลงนาม TOR: ${t.signers
          .map(s => [s.name, s.role, s.position].filter(Boolean).join(' / '))
          .join('; ')}`,
      );
    }
  } else if (d.type === 'plan') {
    const pd = d.planDoc;
    const formName = pd.formKind === 'p03' ? 'แบบ ผ.03 (บัญชีครุภัณฑ์)' : 'แบบ ผ.02 (รายละเอียดโครงการพัฒนา)';
    parts.push(`${formName} · ${planActionLabel(pd.actionMode)} ครั้งที่ ${pd.roundNo || '-'} (พ.ศ. ${pd.planPeriod})`);
    if (pd.formKind === 'p03') {
      if (pd.assetCategory.trim()) parts.push(`ประเภทครุภัณฑ์: ${pd.assetCategory.trim()}`);
      if (pd.assetStrategy.trim()) parts.push(`กลยุทธ์: ${pd.assetStrategy.trim()}`);
      if (pd.assetWorkPlan.trim()) parts.push(`แผนงาน: ${pd.assetWorkPlan.trim()}`);
    } else {
      if (pd.nationalStrategy.trim()) parts.push(`ก. ยุทธศาสตร์ชาติ: ${pd.nationalStrategy.trim()}`);
      if (pd.nesdpMilestone.trim()) parts.push(`ข. แผนฯ 13: ${pd.nesdpMilestone.trim()}`);
      if (pd.sdgGoal.trim()) parts.push(`ค. SDGs: ${pd.sdgGoal.trim()}`);
      if (pd.provinceStrategy.trim()) parts.push(`ง. จังหวัดภูเก็ต: ${pd.provinceStrategy.trim()}`);
      if (pd.localProvinceStrategy.trim()) parts.push(`จ. อปท.ภูเก็ต: ${pd.localProvinceStrategy.trim()}`);
      if (pd.municipalityStrategy.trim()) parts.push(`ยุทธศาสตร์เทศบาล: ${pd.municipalityStrategy.trim()}`);
      if (pd.actionMode === 'edit' && pd.municipalityStrategyNew.trim()) {
        parts.push(`ยุทธศาสตร์เทศบาล (ใหม่): ${pd.municipalityStrategyNew.trim()}`);
      }
      if (pd.strategySub.trim()) parts.push(`กลยุทธ์: ${pd.strategySub.trim()}`);
      if (pd.workPlan.trim()) parts.push(`แผนงาน: ${pd.workPlan.trim()}`);
    }
    const isCompare = pd.actionMode === 'change' || pd.actionMode === 'edit';
    const yearSums = [0, 0, 0, 0, 0];
    pd.items.forEach((it, idx) => {
      const fmtRow = (r: typeof it.current) => {
        const yrs = [r.y1, r.y2, r.y3, r.y4, r.y5]
          .map((v, i) => {
            const n = parseBudgetCell(v);
            return n > 0 ? `${pd.years[i]}=${formatBudgetCell(n)} บาท` : '';
          })
          .filter(Boolean)
          .join(', ');
        return [
          `ชื่อ: ${r.name || '(ว่าง)'}`,
          r.objective ? `วัตถุประสงค์: ${r.objective}` : '',
          r.target ? `เป้าหมาย: ${r.target}` : '',
          `งบประมาณ: ${yrs || 'ไม่ระบุ'}`,
          r.kpi ? `KPI: ${r.kpi}` : '',
          r.outcome ? `ผลที่คาดว่าจะได้รับ: ${r.outcome}` : '',
          r.agency ? `หน่วยงาน: ${r.agency}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
      };
      if (isCompare) {
        parts.push(`รายการ ${idx + 1} [ของเดิม หน้า ${it.oldRefPage || '-'} ลำดับ ${it.oldRefOrder || '-'}]: ${fmtRow(it.oldData)}`);
        parts.push(`รายการ ${idx + 1} [ใหม่ หน้า ${it.newRefPage || '-'} ลำดับ ${it.newRefOrder || '-'}]: ${fmtRow(it.current)}`);
      } else {
        [it.current.y1, it.current.y2, it.current.y3, it.current.y4, it.current.y5].forEach((v, i) => {
          yearSums[i] += parseBudgetCell(v);
        });
        parts.push(`รายการ ${idx + 1}: ${fmtRow(it.current)}`);
      }
    });
    if (!isCompare) {
      const totalStr = yearSums
        .map((n, i) => (n > 0 ? `ปี ${pd.years[i]} รวม ${formatBudgetCell(n)} บาท` : ''))
        .filter(Boolean)
        .join(', ');
      if (totalStr) parts.push(`สรุปรวมงบประมาณ: ${totalStr}`);
    }
    if (pd.note.trim()) parts.push(`หมายเหตุ: ${pd.note.trim()}`);
  } else {
    if (d.headerSubtitle.trim()) parts.push(`หัวข้อย่อย: ${d.headerSubtitle.trim()}`);
    if (d.reference.trim()) parts.push(`อ้างถึง: ${d.reference.trim()}`);
    if (d.attachments.trim()) parts.push(`สิ่งที่ส่งมาด้วย: ${d.attachments.trim()}`);
    if (d.bodyMode === 'structured') {
      if (d.background.trim()) parts.push(`เรื่องเดิม: ${d.background.trim()}`);
      if (d.facts.trim()) parts.push(`ข้อเท็จจริง: ${d.facts.trim()}`);
      if (d.legalBasis.trim()) parts.push(`ข้อระเบียบ/กฎหมาย: ${d.legalBasis.trim()}`);
      if (d.consideration.trim()) parts.push(`ข้อพิจารณา: ${d.consideration.trim()}`);
      if (d.proposal.trim()) parts.push(`ข้อเสนอ: ${d.proposal.trim()}`);
    } else if (d.body.trim()) {
      parts.push(d.body.trim());
    }
    if (d.type === 'minutes' && d.meetingAgenda.length > 0) {
      d.meetingAgenda.forEach((ag, i) => {
        parts.push(`วาระที่ ${i + 1} ${ag.title}: ${ag.discussion || ''} [มติ: ${ag.resolution || '-'}]`);
      });
    }
    if (d.opinions.length > 0) {
      parts.push(
        `ความเห็น: ${d.opinions
          .map(o => `${o.title} (${o.name || '-'} / ${o.position || '-'}): ${o.comment || '-'}`)
          .join('; ')}`,
      );
    }
  }

  const joined = parts.join('\n');
  return joined.length > maxChars ? `${joined.slice(0, maxChars)}\n...(ตัดทอนข้อความส่วนที่ยาวเกิน)` : joined;
}
