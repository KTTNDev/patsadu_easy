import {requireUser} from '@/lib/auth';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {sqliteRepository} from '@/lib/procurement/storage/sqlite';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface BudgetLineSummary {
  id: string;
  fiscalYearBE: number;
  planName: string;
  workName: string;
  categoryGroup: string;
  categoryType: string;
  allocatedAmount: number;
  transferInAmount: number;
  transferOutAmount: number;
  netBudget: number;
  usedAmount: number;
  remainingAmount: number;
  percentUsed: number;
  caseCount: number;
  cases: Array<{
    id: string;
    title: string;
    vendor: string;
    amount: number;
    status: string;
  }>;
}

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  const master = sqliteRepository.getMasterData();
  const allCases = sqliteRepository
    .listCases()
    .filter(
      r =>
        !r.caseInput.projectTitleShort?.trim().startsWith('[ตัวอย่าง]') &&
        r.caseInput.vendor?.id !== 'sample-vendor',
    );

  const lines: BudgetLineSummary[] = master.data.budgetLines.map(b => {
    const netBudget =
      (Number(b.allocatedAmount) || 0) +
      (Number(b.transferInAmount) || 0) -
      (Number(b.transferOutAmount) || 0);
    return {
      id: b.id,
      fiscalYearBE: b.fiscalYearBE,
      planName: b.planName,
      workName: b.workName,
      categoryGroup: b.categoryGroup,
      categoryType: b.categoryType,
      allocatedAmount: Number(b.allocatedAmount) || 0,
      transferInAmount: Number(b.transferInAmount) || 0,
      transferOutAmount: Number(b.transferOutAmount) || 0,
      netBudget,
      usedAmount: 0,
      remainingAmount: netBudget,
      percentUsed: 0,
      caseCount: 0,
      cases: [],
    };
  });

  const unmappedCases: Array<{
    id: string;
    fiscalYearBE: number;
    title: string;
    vendor: string;
    amount: number;
    budgetLabel: string;
  }> = [];

  for (const record of allCases) {
    const ci = record.caseInput;
    const totalAmount = ci.items.reduce(
      (sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0),
      0,
    );
    const fy = ci.budgetLine.fiscalYearBE;

    // Match by id first, then by fiscalYear + categoryType + workName
    const match =
      lines.find(l => l.id && l.id === ci.budgetLine.id) ||
      lines.find(
        l =>
          l.fiscalYearBE === fy &&
          l.categoryType.trim() &&
          l.categoryType.trim() === ci.budgetLine.categoryType.trim() &&
          l.workName.trim() === ci.budgetLine.workName.trim(),
      );

    if (match) {
      match.usedAmount += totalAmount;
      match.caseCount += 1;
      match.cases.push({
        id: ci.id,
        title: ci.projectTitleShort || ci.purposeText || 'งานจัดซื้อจัดจ้าง',
        vendor: ci.vendor.shopName || '-',
        amount: totalAmount,
        status: record.tracker?.status || 'PREPARING_APPROVAL',
      });
    } else {
      unmappedCases.push({
        id: ci.id,
        fiscalYearBE: fy,
        title: ci.projectTitleShort || ci.purposeText || 'งานจัดซื้อจัดจ้าง',
        vendor: ci.vendor.shopName || '-',
        amount: totalAmount,
        budgetLabel: [ci.budgetLine.workName, ci.budgetLine.categoryType].filter(Boolean).join(' · ') || 'ยังไม่ผูกงบประมาณ',
      });
    }
  }

  for (const line of lines) {
    line.remainingAmount = line.netBudget - line.usedAmount;
    line.percentUsed =
      line.netBudget > 0 ? Math.round((line.usedAmount / line.netBudget) * 1000) / 10 : 0;
  }

  const fiscalYears = [
    ...new Set([
      ...lines.map(l => l.fiscalYearBE),
      ...unmappedCases.map(u => u.fiscalYearBE),
    ]),
  ].sort((a, b) => b - a);

  return Response.json(
    {
      fiscalYears,
      lines,
      unmappedCases,
    },
    {headers: PRIVATE_HEADERS},
  );
}
