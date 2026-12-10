import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {guardExportRequest, readExportJson, exportFailure, PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {CaseFolderSchema} from '@/lib/cases/schema';
import {ensureCasesMigrated, sqliteCaseRepository} from '@/lib/cases/server-context';
import {planActionLabel} from '@/lib/plan-defaults';
import {
  bindPlanPackCoreDrafts,
  getPlanPack,
  savePlanPack,
} from '@/lib/plan-packs/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const body = z
      .object({
        packId: z.string().min(1).max(200),
      })
      .parse(await readExportJson(request));

    const stored = getPlanPack(body.packId);
    if (!stored) {
      return Response.json({error: 'ไม่พบชุดงานแผนพัฒนาท้องถิ่น'}, {status: 404, headers: PRIVATE_HEADERS});
    }

    // Ensure both Core drafts (memo + form) exist
    const bindings = bindPlanPackCoreDrafts(stored.packInput.id, stored.version, 'create');
    const memoBinding = bindings.find(b => b.doc_role === 'memo');
    const formBinding = bindings.find(b => b.doc_role === 'form');

    ensureCasesMigrated();
    const record = sqliteCaseRepository.load();

    // If already linked and folder still exists, return it
    if (stored.packInput.linkedCaseFolderId) {
      const existingFolder = record.data.folders.find(
        f => f.id === stored.packInput.linkedCaseFolderId,
      );
      if (existingFolder) {
        return Response.json(
          {ok: true, folderId: existingFolder.id, alreadyLinked: true, pack: stored},
          {headers: PRIVATE_HEADERS},
        );
      }
    }

    const now = new Date().toISOString();
    const stageId = `stg-${randomUUID().slice(0, 8)}`;
    const folderId = `case-${randomUUID().slice(0, 12)}`;
    const p = stored.packInput;
    const badge = p.formKind === 'p03' ? 'ผ.03' : 'ผ.02';
    const actionLabel = planActionLabel(p.actionMode);
    const fyMatch = p.roundNo.match(/(25\d{2})/) || p.planPeriod.match(/(25\d{2})$/);
    const fiscalYearBE = fyMatch ? Number(fyMatch[1]) : new Date().getFullYear() + 543;

    const items = [
      ...(memoBinding?.draft
        ? [
            {
              kind: 'CORE_DOCUMENT' as const,
              id: `ci-${randomUUID().slice(0, 8)}`,
              stageId,
              order: 0,
              documentId: memoBinding.draft.id,
              copies: 1,
            },
          ]
        : []),
      ...(formBinding?.draft
        ? [
            {
              kind: 'CORE_DOCUMENT' as const,
              id: `ci-${randomUUID().slice(0, 8)}`,
              stageId,
              order: 1,
              documentId: formBinding.draft.id,
              copies: 1,
            },
          ]
        : []),
    ];

    const newFolder = CaseFolderSchema.parse({
      id: folderId,
      title: `แผนพัฒนาท้องถิ่น (${badge} ${actionLabel}) — ${p.title}`.slice(0, 290),
      fiscalYearBE,
      status: 'ACTIVE',
      category: 'งานแผนพัฒนาท้องถิ่น',
      description: `ชุดเอกสารขออนุมัติจัดทำร่างแผนพัฒนาท้องถิ่น (พ.ศ. ${p.planPeriod}) ${actionLabel}${p.roundNo ? ` ครั้งที่ ${p.roundNo}` : ''}`,
      stages: [{id: stageId, title: '1. ขออนุมัติจัดทำร่างแผนฯ และแบบ ผ.02/ผ.03', order: 0}],
      variables: [],
      items,
      createdAt: now,
      updatedAt: now,
    });

    sqliteCaseRepository.upsertFolder(newFolder);

    const updatedPack = savePlanPack(
      {
        ...stored,
        packInput: {...stored.packInput, linkedCaseFolderId: folderId},
      },
      stored.version,
    );

    return Response.json(
      {ok: true, folderId, alreadyLinked: false, pack: updatedPack},
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return exportFailure(e);
  }
}
