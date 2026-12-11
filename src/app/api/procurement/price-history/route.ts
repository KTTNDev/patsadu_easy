import {requireUser} from '@/lib/auth';
import {db} from '@/lib/db';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {StoredCaseSchema} from '@/lib/procurement/workspace/model';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface PriceHistoryEntry {
  caseId: string;
  caseTitle: string;
  procurementType: 'BUY' | 'HIRE' | 'RENT';
  vendorName: string;
  vendorTaxId: string;
  date: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface VendorSpendSummary {
  shopName: string;
  taxId: string;
  phone: string;
  caseCount: number;
  totalSpent: number;
  lastDate: string;
}

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  const c = db();
  const hasTable = !!c
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='procurement_domain_cases'")
    .get();
  if (!hasTable) {
    return Response.json({items: [], vendors: []}, {headers: PRIVATE_HEADERS});
  }

  const rows = c
    .prepare('SELECT data, updated_at FROM procurement_domain_cases ORDER BY updated_at DESC')
    .all() as Array<{data: string; updated_at: string}>;

  const items: PriceHistoryEntry[] = [];
  const vendorMap = new Map<string, VendorSpendSummary>();

  for (const row of rows) {
    try {
      const record = StoredCaseSchema.parse(JSON.parse(String(row.data)));
      const ci = record.caseInput;
      if (ci.projectTitleShort?.trim().startsWith('[ตัวอย่าง]') || ci.vendor?.id === 'sample-vendor') {
        continue;
      }

      const date =
        ci.docs.doc10_purchaseOrder.date ||
        ci.docs.doc6_1_purchaseRequest.date ||
        String(row.updated_at).slice(0, 10);
      const vendorName = ci.vendor.shopName?.trim() || 'ไม่ระบุร้านค้า';
      const vendorTaxId = ci.vendor.taxId?.trim() || '';
      const vendorKey = (vendorTaxId || vendorName).toLowerCase();

      let caseTotal = 0;
      for (const item of ci.items) {
        const desc = item.description?.trim();
        if (!desc) continue;
        const qty = Number(item.quantity) || 0;
        const price = Number(item.unitPrice) || 0;
        const lineTotal = qty * price;
        caseTotal += lineTotal;
        items.push({
          caseId: ci.id,
          caseTitle: ci.projectTitleShort || ci.purposeText || 'งานจัดซื้อจัดจ้าง',
          procurementType: ci.procurementType,
          vendorName,
          vendorTaxId,
          date,
          description: desc,
          unit: item.unit || '',
          quantity: qty,
          unitPrice: price,
          lineTotal,
        });
      }

      if (vendorName !== 'ไม่ระบุร้านค้า') {
        const existing = vendorMap.get(vendorKey);
        if (existing) {
          existing.caseCount += 1;
          existing.totalSpent += caseTotal;
          if (date > existing.lastDate) existing.lastDate = date;
        } else {
          vendorMap.set(vendorKey, {
            shopName: vendorName,
            taxId: vendorTaxId,
            phone: ci.vendor.phone || '',
            caseCount: 1,
            totalSpent: caseTotal,
            lastDate: date,
          });
        }
      }
    } catch {
      // skip malformed rows
    }
  }

  items.sort((a, b) => b.date.localeCompare(a.date));
  const vendors = [...vendorMap.values()].sort((a, b) => b.totalSpent - a.totalSpent);

  return Response.json({items, vendors}, {headers: PRIVATE_HEADERS});
}
