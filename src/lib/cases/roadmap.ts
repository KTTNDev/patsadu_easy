import {
  AlignmentType,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {statusLabels, type Draft, type SavedDraft} from '../document';
import {template} from '../templates';
import {formatThaiDate, toThaiDigits, toThaiOfficialText} from '../procurement/formatting';
import {A4_TWIPS, blackBorders, cmToTwip, fontAttributes, ptToHalfPt} from '../procurement/exporters/docx/styles';
import {resolveCaseText} from './resolver';
import type {CaseFolder, LinkedModuleSummary, RoadmapRow} from './types';

const FONT = 'TH SarabunIT๙';

/**
 * Builds the live "ลายแทงประจำแฟ้ม" dynamically by joining lightweight CaseItem pointers
 * against Core `documents` (supporting all 13 Core templates), Procurement, and Inventory.
 */
export function buildCaseRoadmap(
  folder: CaseFolder,
  draftsById: ReadonlyMap<string, SavedDraft | Draft>,
  linkedSummaries?: ReadonlyMap<string, LinkedModuleSummary>,
): RoadmapRow[] {
  const stageMap = new Map(folder.stages.map(s => [s.id, s]));
  const ordered = [...folder.items].sort((a, b) => {
    const sa = stageMap.get(a.stageId)?.order ?? 9999;
    const sb = stageMap.get(b.stageId)?.order ?? 9999;
    if (sa !== sb) return sa - sb;
    return a.order - b.order;
  });

  return ordered.map((item, index): RoadmapRow => {
    const stageTitle = stageMap.get(item.stageId)?.title ?? 'เอกสารทั่วไป';

    if (item.kind === 'CORE_DOCUMENT') {
      const draft = draftsById.get(item.documentId);
      if (!draft) {
        return {
          sequence: index + 1,
          stageId: item.stageId,
          stageTitle,
          itemId: item.id,
          kind: item.kind,
          documentId: item.documentId,
          docTypeLabel: 'เอกสารในระบบหลัก',
          title: `[เอกสารอยู่ในถังขยะหรือถูกลบ · ${item.documentId}]`,
          referenceNo: '-',
          dateIso: '',
          dateThai: '-',
          copies: item.copies,
          statusBadge: 'อยู่ในถังขยะ',
          isMissingCoreDraft: true,
          isExternalOverride: Boolean(item.externalOverrideAttachmentId),
          overrideNote: item.externalOverrideNote,
        };
      }

      const resolvedTitle = resolveCaseText(folder, draft.subject, draftsById, {
        highlightBlanks: false,
        linkedSummaries,
      }).text;
      const tpl = template(draft.type);
      const refNo =
        draft.type === 'announcement'
          ? 'ไม่พิมพ์เลข'
          : draft.number.trim()
            ? toThaiOfficialText(draft.number.trim())
            : 'รอจองเลข';
      const dateIso = draft.date || '';
      const dateThai =
        dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? formatThaiDate(dateIso) : 'รอลงวันที่';
      const signedScanCount = 'signedScanCount' in draft ? draft.signedScanCount : 0;
      const isOverride = Boolean(item.externalOverrideAttachmentId);
      const statusBadge = isOverride
        ? 'ใช้ฉบับแก้ไขภายนอก'
        : signedScanCount > 0
          ? 'เซ็นแล้ว (มีสแกน)'
          : statusLabels[draft.status] || 'ฉบับร่าง';

      return {
        sequence: index + 1,
        stageId: item.stageId,
        stageTitle,
        itemId: item.id,
        kind: item.kind,
        documentId: item.documentId,
        coreTemplateId: draft.type,
        docTypeLabel: tpl.name,
        title: resolvedTitle,
        referenceNo: refNo,
        dateIso,
        dateThai,
        copies: item.copies,
        statusBadge,
        isMissingCoreDraft: false,
        isExternalOverride: isOverride,
        overrideNote: item.externalOverrideNote,
        signedScanCount,
      };
    }

    if (item.kind === 'EXTERNAL_FILE_SLOT') {
      const dateIso = item.externalDate || '';
      const dateThai =
        dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? formatThaiDate(dateIso) : 'ยังไม่ระบุวันที่';
      const hasFile = Boolean(item.attachmentId);
      return {
        sequence: index + 1,
        stageId: item.stageId,
        stageTitle,
        itemId: item.id,
        kind: item.kind,
        docTypeLabel: 'เอกสารภายนอก',
        title: toThaiOfficialText(item.title),
        referenceNo: item.externalDocNo ? toThaiOfficialText(item.externalDocNo) : '-',
        dateIso,
        dateThai,
        copies: item.copies,
        statusBadge: hasFile
          ? item.binderBehavior === 'EMBED_UPLOADED_FILE'
            ? 'แนบไฟล์แล้ว (รวมเล่ม)'
            : 'แนบไฟล์แล้ว (พิมพ์แผ่นคั่น)'
          : 'แทรกเอกสารต้นฉบับ',
        isExternalOverride: false,
        stampReminderNote: item.stampReminderNote,
      };
    }

    const summary = linkedSummaries?.get(item.id);
    const modLabel =
      item.targetModule === 'PROCUREMENT'
        ? 'ผูกจัดซื้อจัดจ้าง'
        : item.targetModule === 'INVENTORY_REQUISITION'
          ? 'ผูกใบเบิกพัสดุ'
          : item.targetModule === 'LEGAL_DOCUMENT'
            ? 'ระเบียบ/กฎหมายประกอบ'
            : 'ผูกใบยืมครุภัณฑ์';
    const dateIso = summary?.date || '';
    const dateThai =
      dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso)
        ? formatThaiDate(dateIso)
        : dateIso
          ? toThaiOfficialText(dateIso)
          : item.targetModule === 'LEGAL_DOCUMENT'
            ? '-'
            : 'ยังไม่ระบุวันที่';

    return {
      sequence: index + 1,
      stageId: item.stageId,
      stageTitle,
      itemId: item.id,
      kind: item.kind,
      docTypeLabel: modLabel,
      title: summary?.title || item.title || modLabel,
      referenceNo: summary?.referenceNo ? toThaiOfficialText(summary.referenceNo) : 'ยังไม่ผูก',
      dateIso,
      dateThai,
      copies: 1,
      statusBadge: summary?.found
        ? summary.isIncomplete
          ? 'ข้อมูลยังไม่ครบ'
          : 'เชื่อมโยงสด'
        : 'ยังไม่ผูกข้อมูล',
      isExternalOverride: false,
      totalAmount: summary?.totalAmount,
    };
  });
}

export function buildRoadmapChecklistText(
  folder: CaseFolder,
  draftsById: ReadonlyMap<string, SavedDraft | Draft>,
  linkedSummaries?: ReadonlyMap<string, LinkedModuleSummary>,
): string {
  const rows = buildCaseRoadmap(folder, draftsById, linkedSummaries);
  const lines: string[] = [
    `ลายแทงและเช็กลิสต์แฟ้มงาน: ${toThaiOfficialText(folder.title)}`,
    `ปีงบประมาณ พ.ศ. ${toThaiDigits(String(folder.fiscalYearBE))} · ทั้งหมด ${toThaiDigits(String(rows.length))} รายการ`,
    '='.repeat(72),
  ];

  let currentStage = '';
  for (const r of rows) {
    if (r.stageTitle !== currentStage) {
      currentStage = r.stageTitle;
      lines.push('', `[${toThaiOfficialText(currentStage)}]`);
    }
    const amt =
      r.totalAmount !== undefined && r.totalAmount > 0
        ? ` · ยอด ${toThaiDigits(r.totalAmount.toLocaleString('en-US', {minimumFractionDigits: 2}))} บาท`
        : '';
    lines.push(
      `  ${toThaiDigits(String(r.sequence))}. [${r.docTypeLabel}] ${r.title} | เลขที่: ${r.referenceNo} | วันที่: ${r.dateThai} | ${toThaiDigits(String(r.copies))} ชุด | ${r.statusBadge}${amt}`,
    );
    if (r.stampReminderNote) {
      lines.push(`     หมายเหตุ: ${toThaiOfficialText(r.stampReminderNote)}`);
    }
  }
  return lines.join('\n');
}

export async function renderRoadmapChecklistDocx(
  folder: CaseFolder,
  draftsById: ReadonlyMap<string, SavedDraft | Draft>,
  linkedSummaries?: ReadonlyMap<string, LinkedModuleSummary>,
): Promise<Buffer> {
  const rows = buildCaseRoadmap(folder, draftsById, linkedSummaries);
  const run = (text: string, bold = false, sizePt = 15) =>
    new TextRun({
      text,
      bold,
      size: ptToHalfPt(sizePt),
      font: fontAttributes(FONT),
    });

  const colWidths = [800, 1800, 3200, 1500, 1300, 900];
  const headerRow = new TableRow({
    tableHeader: true,
    children: ['ลำดับ', 'รอบเสนอเซ็น', 'รายการเอกสาร', 'เลขที่', 'วันที่', 'จำนวน/สถานะ'].map(
      (label, i) =>
        new TableCell({
          width: {size: colWidths[i], type: WidthType.DXA},
          borders: blackBorders,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [run(label, true, 14)],
            }),
          ],
        }),
    ),
  });

  const dataRows = rows.map(
    r =>
      new TableRow({
        children: [
          toThaiDigits(String(r.sequence)),
          toThaiOfficialText(r.stageTitle),
          `${r.title} (${r.docTypeLabel})`,
          r.referenceNo,
          r.dateThai,
          `${toThaiDigits(String(r.copies))} ชุด · ${r.statusBadge}`,
        ].map(
          (val, i) =>
            new TableCell({
              width: {size: colWidths[i], type: WidthType.DXA},
              borders: blackBorders,
              children: [
                new Paragraph({
                  alignment: i === 0 ? AlignmentType.CENTER : AlignmentType.LEFT,
                  children: [run(val, false, 14)],
                }),
              ],
            }),
        ),
      }),
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {width: A4_TWIPS.width, height: A4_TWIPS.height},
            margin: {
              top: cmToTwip(2),
              bottom: cmToTwip(2),
              left: cmToTwip(2.2),
              right: cmToTwip(2),
            },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [run('ใบปะหน้าลายแทงและเช็กลิสต์ประจำแฟ้มงานสารบรรณ', true, 18)],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: {after: 160},
            children: [
              run(
                `${toThaiOfficialText(folder.title)} · ปีงบประมาณ พ.ศ. ${toThaiDigits(String(folder.fiscalYearBE))}`,
                false,
                16,
              ),
            ],
          }),
          new Table({
            width: {size: 9500, type: WidthType.DXA},
            layout: TableLayoutType.FIXED,
            rows: [headerRow, ...dataRows],
          }),
        ],
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
