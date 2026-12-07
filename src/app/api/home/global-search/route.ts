import {requireUser} from '@/lib/auth';
import {db, listDrafts} from '@/lib/db';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {sqliteRepository} from '@/lib/procurement/storage/sqlite';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface GlobalSearchResultItem {
  id: string;
  kind: 'document' | 'procurement' | 'case' | 'law';
  title: string;
  subtitle: string;
  targetId: string;
}

function norm(s: string): string {
  return s
    .replace(/[๐-๙]/g, d => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(d)))
    .normalize('NFC')
    .toLocaleLowerCase('th-TH');
}

function matchesAll(haystack: string, terms: string[]): boolean {
  const h = norm(haystack);
  return terms.every(t => h.includes(t));
}

export async function GET(request: Request) {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  const url = new URL(request.url);
  const rawQuery = (url.searchParams.get('q') || '').trim();
  const terms = norm(rawQuery).split(/\s+/).filter(Boolean);
  if (terms.length === 0 || rawQuery.length < 2) {
    return Response.json({items: []}, {headers: PRIVATE_HEADERS});
  }

  const results: GlobalSearchResultItem[] = [];

  // 1. Procurement Cases (title, vendor, CNTR contract no, e-GP project no, item descriptions)
  try {
    const cases = sqliteRepository
      .listCases()
      .filter(
        r =>
          !r.caseInput.projectTitleShort?.trim().startsWith('[ตัวอย่าง]') &&
          r.caseInput.vendor?.id !== 'sample-vendor',
      );
    let count = 0;
    for (const rec of cases) {
      if (count >= 8) break;
      const ci = rec.caseInput;
      const hay = [
        ci.projectTitleShort,
        ci.purposeText,
        ci.vendor.shopName,
        ci.vendor.taxId,
        ci.docs.laasContractNo,
        ci.docs.egpProjectNo,
        ci.docs.laasPurchaseReportNo,
        ci.budgetLine.categoryType,
        ...ci.items.map(it => it.description),
      ]
        .filter(Boolean)
        .join(' ');
      if (matchesAll(hay, terms)) {
        const metaParts = [
          ci.vendor.shopName,
          ci.docs.laasContractNo,
          ci.docs.egpProjectNo ? `e-GP ${ci.docs.egpProjectNo}` : '',
        ].filter(Boolean);
        results.push({
          id: `proc-${ci.id}`,
          kind: 'procurement',
          title: ci.projectTitleShort || ci.purposeText || 'งานจัดซื้อจัดจ้าง',
          subtitle: metaParts.join(' · ') || 'งานจัดซื้อจัดจ้าง',
          targetId: ci.id,
        });
        count += 1;
      }
    }
  } catch {
    // non-fatal
  }

  // 2. Core Documents (full-text across subject, number, recipient, body, background, proposal)
  try {
    const drafts = listDrafts();
    let count = 0;
    for (const d of drafts) {
      if (count >= 8) break;
      const hay = [
        d.subject,
        d.number,
        d.recipient,
        d.department,
        d.body,
        d.background,
        d.legalBasis,
        d.facts,
        d.consideration,
        d.proposal,
      ]
        .filter(Boolean)
        .join(' ');
      if (matchesAll(hay, terms)) {
        results.push({
          id: `doc-${d.id}`,
          kind: 'document',
          title: d.subject || 'ร่างหนังสือ',
          subtitle: [d.number || 'ยังไม่มีเลขที่', d.recipient].filter(Boolean).join(' · '),
          targetId: d.id,
        });
        count += 1;
      }
    }
  } catch {
    // non-fatal
  }

  // 3. Case Folders (folder titles, descriptions, fiscal year, item titles)
  try {
    const c = db();
    const hasCases = !!c
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='case_folder_domain_state'")
      .get();
    if (hasCases) {
      const row = c.prepare('SELECT data FROM case_folder_domain_state LIMIT 1').get() as
        | {data?: string}
        | undefined;
      if (row?.data) {
        const parsed = JSON.parse(String(row.data)) as {
          folders?: Array<{
            id: string;
            title?: string;
            description?: string;
            fiscalYearBE?: number;
            items?: Array<{title?: string; docNo?: string}>;
          }>;
        };
        let count = 0;
        for (const f of parsed.folders ?? []) {
          if (count >= 6) break;
          const hay = [
            f.title,
            f.description,
            f.fiscalYearBE ? `ปี ${f.fiscalYearBE}` : '',
            ...(f.items ?? []).map(it => `${it.title || ''} ${it.docNo || ''}`),
          ]
            .filter(Boolean)
            .join(' ');
          if (matchesAll(hay, terms)) {
            results.push({
              id: `case-${f.id}`,
              kind: 'case',
              title: f.title || 'แฟ้มงานสารบรรณ',
              subtitle: f.fiscalYearBE ? `แฟ้มงาน · ปีงบ ${f.fiscalYearBE}` : 'แฟ้มงานสารบรรณ',
              targetId: f.id,
            });
            count += 1;
          }
        }
      }
    }
  } catch {
    // non-fatal
  }

  // 4. Legal Library
  try {
    const c = db();
    const hasLaws = !!c
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='legal_library'")
      .get();
    if (hasLaws) {
      const rows = c.prepare('SELECT id, data FROM legal_library').all() as Array<{
        id: string;
        data: string;
      }>;
      let count = 0;
      for (const r of rows) {
        if (count >= 6) break;
        const law = JSON.parse(String(r.data)) as {
          title?: string;
          number?: string;
          category?: string;
          summary?: string;
          year?: string;
        };
        const hay = [law.title, law.number, law.category, law.summary, law.year]
          .filter(Boolean)
          .join(' ');
        if (matchesAll(hay, terms)) {
          results.push({
            id: `law-${r.id}`,
            kind: 'law',
            title: law.title || 'ระเบียบ/กฎหมาย',
            subtitle: [law.category, law.number, law.year].filter(Boolean).join(' · ') || 'คลังกฎหมาย',
            targetId: r.id,
          });
          count += 1;
        }
      }
    }
  } catch {
    // non-fatal
  }

  return Response.json({items: results}, {headers: PRIVATE_HEADERS});
}
