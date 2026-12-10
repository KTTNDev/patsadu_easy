import {z} from 'zod';
import {guardExportRequest, readExportJson, exportFailure, PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import {AnnualAssetAuditConfigSchema} from '@/lib/inventory/asset-audit-report';
import {buildAnnualAssetAuditXlsx} from '@/lib/inventory/asset-audit-xlsx';

export const runtime = 'nodejs';

const RequestSchema = z.object({
  config: AnnualAssetAuditConfigSchema,
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const body = RequestSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    const record = await repo.load({bypassCache: true});
    const assets = record.data.assets ?? [];

    const buf = await buildAnnualAssetAuditXlsx(assets, body.config);
    const filename = `รายงานตรวจสอบครุภัณฑ์ประจำปี_${body.config.fiscalYearBE}.xlsx`;
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        ...PRIVATE_HEADERS,
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      },
    });
  } catch (e) {
    return exportFailure(e);
  }
}
