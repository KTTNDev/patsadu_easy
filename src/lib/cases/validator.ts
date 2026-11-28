import type {Draft, SavedDraft} from '../document';
import {THAI_PUBLIC_HOLIDAYS} from '../procurement/holidays';
import {extractCrossRefTokens} from './resolver';
import type {CaseFolder, CaseValidationIssue, LinkedModuleSummary} from './types';

function collectDraftStrings(draft: Draft): string[] {
  return [
    draft.subject,
    draft.headerSubtitle,
    draft.reference,
    draft.attachments,
    draft.body,
    draft.background,
    draft.facts,
    draft.legalBasis,
    draft.consideration,
    draft.proposal,
    draft.closing,
    ...draft.opinions.map(o => o.comment),
    ...draft.appendixPages.map(p => p.body),
  ].filter(Boolean);
}

function extractTrailingInt(docNumber: string): number | null {
  const normalized = docNumber.replace(/[๐-๙]/g, d => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(d)));
  const slashMatch = normalized.match(/\/(\d+)\s*$/);
  if (slashMatch) return Number(slashMatch[1]);
  const leadingMatch = normalized.match(/^(\d+)\//);
  if (leadingMatch) return Number(leadingMatch[1]);
  const bareMatch = normalized.match(/(\d+)\s*$/);
  return bareMatch ? Number(bareMatch[1]) : null;
}

export interface ValidateCaseOptions {
  draftsById: ReadonlyMap<string, SavedDraft | Draft>;
  linkedSummaries?: ReadonlyMap<string, LinkedModuleSummary>;
}

/**
 * Validates a Core-Native CaseFolder against live Core `SavedDraft`s:
 * 1. Missing/soft-deleted Core document pointers (`MISSING_CORE_DOCUMENT`)
 * 2. Cross-document `@ref` chronology (`REF_CHRONOLOGY_ERROR`) & unresolved refs (`UNRESOLVED_REFERENCE`)
 * 3. Thai weekend/public holiday dates (`DATE_ON_HOLIDAY`)
 * 4. Same-type running number ordering & duplicates (`SAME_TRACK_NUMBER_ORDER`)
 * 5. Linked Procurement/Inventory completeness (`LINKED_MODULE_INCOMPLETE`)
 */
export function validateCaseFolder(
  folder: CaseFolder,
  options: ValidateCaseOptions,
): CaseValidationIssue[] {
  const issues: CaseValidationIssue[] = [];
  const {draftsById, linkedSummaries} = options;
  const itemById = new Map(folder.items.map(i => [i.id, i]));
  const itemByDocId = new Map<string, string>();

  for (const item of folder.items) {
    if (item.kind === 'CORE_DOCUMENT') {
      itemByDocId.set(item.documentId, item.id);
    }
  }

  // Group Core docs by (type + year) to verify running number chronology
  const trackGroups = new Map<
    string,
    Array<{itemId: string; title: string; date: string; num: number; rawNum: string}>
  >();

  for (const item of folder.items) {
    if (item.kind === 'CORE_DOCUMENT') {
      const draft = draftsById.get(item.documentId);
      if (!draft) {
        issues.push({
          code: 'MISSING_CORE_DOCUMENT',
          severity: 'WARNING',
          itemIds: [item.id],
          messageTh: `เอกสารในแฟ้ม (รหัส ${item.documentId}) ถูกลบหรืออยู่ในถังขยะของระบบหลัก`,
          suggestedFix: 'กู้คืนเอกสารจากถังขยะในแดชบอร์ดเอกสาร หรือนำรายการนี้ออกจากลายแทง',
        });
        continue;
      }

      // Check holiday / weekend date
      if (draft.date && /^\d{4}-\d{2}-\d{2}$/.test(draft.date)) {
        const day = new Date(`${draft.date}T00:00:00Z`).getUTCDay();
        const holiday =
          THAI_PUBLIC_HOLIDAYS[draft.date] ??
          (day === 0 || day === 6 ? 'วันหยุดสุดสัปดาห์' : undefined);
        if (holiday) {
          issues.push({
            code: 'DATE_ON_HOLIDAY',
            severity: 'WARNING',
            itemIds: [item.id],
            messageTh: `เอกสาร "${draft.subject}" ลงวันที่ตรงกับวันหยุดราชการ (${holiday} · ${draft.date})`,
            suggestedFix: 'พิจารณาเลื่อนวันที่หนังสือไปยังวันทำการถัดไป',
          });
        }
      }

      // Check same-track running number monotonicity (for numbered types: internal, external, order)
      if (
        ['internal', 'external', 'order'].includes(draft.type) &&
        draft.number.trim() &&
        draft.date &&
        /^\d{4}-\d{2}-\d{2}$/.test(draft.date)
      ) {
        const num = extractTrailingInt(draft.number);
        if (num !== null) {
          const trackKey = `${draft.type}:${draft.date.slice(0, 4)}`;
          const arr = trackGroups.get(trackKey) ?? [];
          arr.push({
            itemId: item.id,
            title: draft.subject,
            date: draft.date,
            num,
            rawNum: draft.number,
          });
          trackGroups.set(trackKey, arr);
        }
      }

      // Check @ref tokens inside this Core draft
      const allText = collectDraftStrings(draft).join('\n');
      const refs = extractCrossRefTokens(allText);
      for (const ref of refs) {
        let targetDate = '';
        let targetTitle = '';
        let found = false;

        const directDraft = draftsById.get(ref.targetId);
        const refItem = itemById.get(ref.targetId);
        if (directDraft) {
          found = true;
          targetDate = directDraft.date;
          targetTitle = directDraft.subject;
        } else if (refItem?.kind === 'CORE_DOCUMENT') {
          const d = draftsById.get(refItem.documentId);
          if (d) {
            found = true;
            targetDate = d.date;
            targetTitle = d.subject;
          }
        } else if (refItem?.kind === 'EXTERNAL_FILE_SLOT') {
          found = true;
          targetDate = refItem.externalDate || '';
          targetTitle = refItem.title;
        } else if (refItem?.kind === 'LINKED_MODULE_REF') {
          const sum = linkedSummaries?.get(refItem.id);
          if (sum?.found) {
            found = true;
            targetDate = sum.date;
            targetTitle = sum.title;
          }
        }

        if (!found) {
          issues.push({
            code: 'UNRESOLVED_REFERENCE',
            severity: 'ERROR',
            itemIds: [item.id],
            messageTh: `เอกสาร "${draft.subject}" อ้างอิง ${ref.raw} แต่ไม่พบเอกสารปลายทางในระบบ`,
            suggestedFix: 'ตรวจสอบหรือเลือกเอกสารอ้างอิงใหม่ผ่านปุ่ม "@ อ้างอิงเอกสารในแฟ้ม"',
          });
        } else if (
          draft.date &&
          targetDate &&
          /^\d{4}-\d{2}-\d{2}$/.test(draft.date) &&
          /^\d{4}-\d{2}-\d{2}$/.test(targetDate) &&
          draft.date < targetDate
        ) {
          const targetItemId = itemByDocId.get(ref.targetId) ?? ref.targetId;
          issues.push({
            code: 'REF_CHRONOLOGY_ERROR',
            severity: 'ERROR',
            itemIds: [item.id, targetItemId],
            messageTh: `ลำดับวันที่ขัดแย้ง: "${draft.subject}" (${draft.date}) อ้างถึง "${targetTitle}" ซึ่งลงวันที่ทีหลัง (${targetDate})`,
            suggestedFix: 'ปรับวันที่ของเอกสารที่อ้างถึงให้มาก่อน หรือปรับวันที่เอกสารฉบับนี้ให้ไม่น้อยกว่าวันที่เอกสารที่อ้างถึง',
          });
        }
      }
    } else if (item.kind === 'LINKED_MODULE_REF') {
      const sum = linkedSummaries?.get(item.id);
      if (sum && (!sum.found || sum.isIncomplete)) {
        issues.push({
          code: 'LINKED_MODULE_INCOMPLETE',
          severity: 'WARNING',
          itemIds: [item.id],
          messageTh: `งานที่เชื่อมโยง "${sum.title}": ${sum.incompleteReasons.join(', ') || 'ข้อมูลยังไม่ครบถ้วน'}`,
          suggestedFix: 'เปิดโมดูลต้นทางเพื่อตรวจสอบหรืออัปเดตข้อมูลให้ครบถ้วน',
        });
      }
    }
  }

  // Evaluate same-track number ordering
  for (const entries of trackGroups.values()) {
    if (entries.length < 2) continue;
    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (curr.num === prev.num) {
        issues.push({
          code: 'SAME_TRACK_NUMBER_ORDER',
          severity: 'ERROR',
          itemIds: [prev.itemId, curr.itemId],
          messageTh: `เลขที่หนังสือซ้ำกันในแฟ้ม: "${prev.title}" และ "${curr.title}" ใช้เลข ${curr.rawNum} เหมือนกัน`,
          suggestedFix: 'ตรวจสอบเลขทะเบียนหนังสือให้ไม่ซ้ำกัน',
        });
      } else if (curr.date > prev.date && curr.num < prev.num) {
        issues.push({
          code: 'SAME_TRACK_NUMBER_ORDER',
          severity: 'WARNING',
          itemIds: [prev.itemId, curr.itemId],
          messageTh: `ลำดับเลขทะเบียนย้อนกลับ: "${curr.title}" (${curr.date}) ใช้เลข ${curr.rawNum} ซึ่งน้อยกว่า "${prev.title}" (${prev.date}, เลข ${prev.rawNum})`,
          suggestedFix: 'ตรวจสอบลำดับเลขที่หนังสือให้เรียงตามวันที่ออกหนังสือ',
        });
      }
    }
  }

  return issues;
}
