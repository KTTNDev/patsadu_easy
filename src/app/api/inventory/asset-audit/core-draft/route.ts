import {z} from 'zod';
import {writeDraftBatch} from '@/lib/db';
import {guardExportRequest, readExportJson, exportFailure, PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import {
  AnnualAssetAuditConfigSchema,
  buildAnnualAssetAuditMemoDraft,
  buildAssetRegisterCoreDraft,
} from '@/lib/inventory/asset-audit-report';

export const runtime = 'nodejs';

const RequestSchema = z.object({
  kind: z.enum(['MEMO', 'REGISTER_GOOD', 'REGISTER_DAMAGED', 'ALL_BUNDLE']).default('MEMO'),
  config: AnnualAssetAuditConfigSchema,
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const body = RequestSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    const record = await repo.load({bypassCache: true});
    const assets = record.data.assets ?? [];

    const draftsToSave =
      body.kind === 'MEMO'
        ? [buildAnnualAssetAuditMemoDraft(assets, body.config)]
        : body.kind === 'REGISTER_GOOD'
          ? [buildAssetRegisterCoreDraft(assets, body.config, 'GOOD')]
          : body.kind === 'REGISTER_DAMAGED'
            ? [buildAssetRegisterCoreDraft(assets, body.config, 'DAMAGED')]
            : [
                buildAnnualAssetAuditMemoDraft(assets, body.config),
                buildAssetRegisterCoreDraft(assets, body.config, 'GOOD'),
                buildAssetRegisterCoreDraft(assets, body.config, 'DAMAGED'),
              ];

    const saved = writeDraftBatch(draftsToSave.map(input => ({input})));
    return Response.json({ok: true, drafts: saved}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}
