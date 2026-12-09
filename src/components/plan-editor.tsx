'use client';

import {Copy, Plus, Trash2} from 'lucide-react';
import type {Draft} from '@/lib/document';
import {
  createPlanItem,
  formatBudgetCell,
  parseBudgetCell,
  planChangeBannerPrefix,
  type PlanActionMode,
  type PlanDoc,
  type PlanFormKind,
  type PlanItem,
  type PlanRowData,
} from '@/lib/plan-defaults';

type PatchFn = (patch: Partial<Draft>) => void;

const pillStyle = (active: boolean): React.CSSProperties => ({
  padding: '6px 12px',
  borderRadius: 8,
  border: `1px solid ${active ? '#05386B' : '#CBD5E1'}`,
  background: active ? '#05386B' : '#FFFFFF',
  color: active ? '#FFFFFF' : '#1E293B',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
});

export function PlanHeaderEditor({draft, onChange}: {draft: Draft; onChange: PatchFn}) {
  const pd = draft.planDoc;
  const isP03 = pd.formKind === 'p03';
  const patchPlan = (patch: Partial<PlanDoc>) => onChange({planDoc: {...pd, ...patch}});

  function switchFormKind(kind: PlanFormKind) {
    if (kind === pd.formKind) return;
    const nextItems = pd.items.length ? pd.items : [createPlanItem(kind, draft.department || 'กองสวัสดิการสังคม')];
    patchPlan({formKind: kind, items: nextItems});
  }

  function switchActionMode(mode: PlanActionMode) {
    patchPlan({actionMode: mode});
  }

  function updateYear(index: number, value: string) {
    const next = [...pd.years] as [string, string, string, string, string];
    next[index] = value;
    patchPlan({years: next});
  }

  return (
    <>
      <label className="wide">
        ชื่อร่างในรายการเอกสาร<span className="required"> *</span>
        <input
          maxLength={300}
          required
          value={draft.subject}
          placeholder="เช่น แบบ ผ.03 เพิ่มเติมครุภัณฑ์เครื่องขยายเสียง ครั้งที่ 1/2570"
          onChange={e => onChange({subject: e.target.value})}
        />
      </label>

      <div className="wide" style={{display: 'flex', flexDirection: 'column', gap: 8}}>
        <span style={{fontSize: 13, fontWeight: 600, color: '#334155'}}>แบบฟอร์ม</span>
        <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
          <button type="button" style={pillStyle(!isP03)} onClick={() => switchFormKind('p02')}>
            แบบ ผ.02 (รายละเอียดโครงการพัฒนา)
          </button>
          <button type="button" style={pillStyle(isP03)} onClick={() => switchFormKind('p03')}>
            แบบ ผ.03 (บัญชีครุภัณฑ์)
          </button>
        </div>
      </div>

      <div className="wide" style={{display: 'flex', flexDirection: 'column', gap: 8}}>
        <span style={{fontSize: 13, fontWeight: 600, color: '#334155'}}>ประเภทการดำเนินการ</span>
        <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
          <button type="button" style={pillStyle(pd.actionMode === 'add')} onClick={() => switchActionMode('add')}>
            เพิ่มเติม
          </button>
          <button type="button" style={pillStyle(pd.actionMode === 'change')} onClick={() => switchActionMode('change')}>
            เปลี่ยนแปลง (ของเดิม / ขอเปลี่ยนแปลงเป็น)
          </button>
          <button type="button" style={pillStyle(pd.actionMode === 'edit')} onClick={() => switchActionMode('edit')}>
            แก้ไข (ของเดิม / ขอแก้ไขเป็น)
          </button>
        </div>
      </div>

      <label>
        หน่วยงาน
        <input
          maxLength={300}
          value={draft.organization}
          placeholder="เทศบาลตำบลฉลอง"
          onChange={e => onChange({organization: e.target.value})}
        />
      </label>

      <label>
        ช่วงปีแผนพัฒนาท้องถิ่น (พ.ศ.)
        <input
          maxLength={100}
          value={pd.planPeriod}
          placeholder="2566 - 2570"
          onChange={e => patchPlan({planPeriod: e.target.value})}
        />
      </label>

      <label>
        ครั้งที่ / ปี
        <input
          maxLength={100}
          value={pd.roundNo}
          placeholder="1/2570"
          onChange={e => patchPlan({roundNo: e.target.value})}
        />
      </label>

      <div className="wide" style={{display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6}}>
        {pd.years.map((yr, idx) => (
          <label key={idx} style={{fontSize: 12}}>
            ปีงบฯ ช่อง {idx + 1}
            <input
              maxLength={20}
              value={yr}
              onChange={e => updateYear(idx, e.target.value)}
              style={{textAlign: 'center', fontVariantNumeric: 'tabular-nums'}}
            />
          </label>
        ))}
      </div>

      {!isP03 ? (
        <>
          <label className="wide">
            ก. ยุทธศาสตร์ชาติ 20 ปี ยุทธศาสตร์ที่
            <input
              maxLength={500}
              value={pd.nationalStrategy}
              onChange={e => patchPlan({nationalStrategy: e.target.value})}
            />
          </label>
          <label className="wide">
            ข. แผนพัฒนาเศรษฐกิจและสังคมแห่งชาติ ฉบับที่ 13 หมุดหมายที่
            <input
              maxLength={500}
              value={pd.nesdpMilestone}
              onChange={e => patchPlan({nesdpMilestone: e.target.value})}
            />
          </label>
          <label className="wide">
            ค. Sustainable Development Goals : SDGs เป้าหมายที่
            <input
              maxLength={500}
              value={pd.sdgGoal}
              onChange={e => patchPlan({sdgGoal: e.target.value})}
            />
          </label>
          <label className="wide">
            ง. ยุทธศาสตร์จังหวัดภูเก็ต ยุทธศาสตร์ที่
            <input
              maxLength={500}
              value={pd.provinceStrategy}
              onChange={e => patchPlan({provinceStrategy: e.target.value})}
            />
          </label>
          <label className="wide">
            จ. ยุทธศาสตร์การพัฒนาของ อปท.ในเขตจังหวัดภูเก็ต ยุทธศาสตร์ที่
            <input
              maxLength={500}
              value={pd.localProvinceStrategy}
              onChange={e => patchPlan({localProvinceStrategy: e.target.value})}
            />
          </label>
          <label className="wide">
            {pd.actionMode === 'edit' ? '(ของเดิม) ยุทธศาสตร์เทศบาลที่' : 'ยุทธศาสตร์เทศบาลที่'}
            <input
              maxLength={500}
              value={pd.municipalityStrategy}
              onChange={e => patchPlan({municipalityStrategy: e.target.value})}
            />
          </label>
          {pd.actionMode === 'edit' && (
            <label className="wide">
              (ขอแก้ไขเป็น) ยุทธศาสตร์เทศบาลที่
              <input
                maxLength={500}
                value={pd.municipalityStrategyNew}
                onChange={e => patchPlan({municipalityStrategyNew: e.target.value})}
              />
            </label>
          )}
          <label className="wide">
            1.1 กลยุทธ์
            <input
              maxLength={500}
              value={pd.strategySub}
              onChange={e => patchPlan({strategySub: e.target.value})}
            />
          </label>
          <label className="wide">
            (1) แผนงาน
            <input
              maxLength={500}
              value={pd.workPlan}
              onChange={e => patchPlan({workPlan: e.target.value})}
            />
          </label>
        </>
      ) : (
        <>
          <label className="wide">
            1. ประเภทครุภัณฑ์
            <input
              maxLength={500}
              value={pd.assetCategory}
              placeholder="เช่น ครุภัณฑ์โฆษณาและเผยแพร่ / ครุภัณฑ์คอมพิวเตอร์"
              onChange={e => patchPlan({assetCategory: e.target.value})}
            />
          </label>
          <label className="wide">
            1.1 กลยุทธ์
            <input
              maxLength={500}
              value={pd.assetStrategy}
              onChange={e => patchPlan({assetStrategy: e.target.value})}
            />
          </label>
          <label className="wide">
            (1) แผนงาน
            <input
              maxLength={500}
              value={pd.assetWorkPlan}
              placeholder="เช่น แผนงานสังคมสงเคราะห์"
              onChange={e => patchPlan({assetWorkPlan: e.target.value})}
            />
          </label>
        </>
      )}
    </>
  );
}

function RowFields({
  row,
  isP03,
  years,
  onChange,
}: {
  row: PlanRowData;
  isP03: boolean;
  years: [string, string, string, string, string];
  onChange: (patch: Partial<PlanRowData>) => void;
}) {
  const yearKeys = ['y1', 'y2', 'y3', 'y4', 'y5'] as const;
  return (
    <div style={{display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8}}>
      <label style={{gridColumn: '1 / -1'}}>
        {isP03 ? 'ครุภัณฑ์' : 'ชื่อโครงการ'}
        <textarea
          rows={2}
          maxLength={1000}
          value={row.name}
          onChange={e => onChange({name: e.target.value})}
        />
      </label>

      {!isP03 && (
        <label style={{gridColumn: '1 / -1'}}>
          วัตถุประสงค์
          <textarea
            rows={2}
            maxLength={3000}
            value={row.objective}
            onChange={e => onChange({objective: e.target.value})}
          />
        </label>
      )}

      <label style={{gridColumn: '1 / -1'}}>
        {isP03 ? 'เป้าหมาย (ผลผลิตของครุภัณฑ์)' : 'เป้าหมาย (ผลผลิตของโครงการ)'}
        <textarea
          rows={3}
          maxLength={4000}
          value={row.target}
          onChange={e => onChange({target: e.target.value})}
        />
      </label>

      <div
        style={{
          gridColumn: '1 / -1',
          display: 'grid',
          gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
          gap: 6,
        }}
      >
        {yearKeys.map((yk, idx) => (
          <label key={yk} style={{fontSize: 12}}>
            ปี {years[idx]} (บาท)
            <input
              maxLength={60}
              value={row[yk]}
              placeholder="-"
              onChange={e => onChange({[yk]: e.target.value})}
              style={{textAlign: 'right', fontVariantNumeric: 'tabular-nums'}}
            />
          </label>
        ))}
      </div>

      {!isP03 && (
        <label>
          ตัวชี้วัด (KPI)
          <textarea
            rows={2}
            maxLength={2000}
            value={row.kpi}
            onChange={e => onChange({kpi: e.target.value})}
          />
        </label>
      )}

      <label style={isP03 ? {gridColumn: '1 / -1'} : undefined}>
        ผลที่คาดว่าจะได้รับ
        <textarea
          rows={2}
          maxLength={3000}
          value={row.outcome}
          onChange={e => onChange({outcome: e.target.value})}
        />
      </label>

      <label style={{gridColumn: '1 / -1'}}>
        หน่วยงานรับผิดชอบหลัก
        <input
          maxLength={300}
          value={row.agency}
          placeholder="เช่น กองสวัสดิการสังคม"
          onChange={e => onChange({agency: e.target.value})}
        />
      </label>
    </div>
  );
}

export function PlanItemsEditor({draft, onChange}: {draft: Draft; onChange: PatchFn}) {
  const pd = draft.planDoc;
  const isP03 = pd.formKind === 'p03';
  const isCompare = pd.actionMode === 'change' || pd.actionMode === 'edit';
  const changeLabel = planChangeBannerPrefix(pd.actionMode);
  const patchPlan = (patch: Partial<PlanDoc>) => onChange({planDoc: {...pd, ...patch}});

  function updateItem(index: number, patch: Partial<PlanItem>) {
    const next = pd.items.map((it, i) => (i === index ? {...it, ...patch} : it));
    patchPlan({items: next});
  }

  function addItem() {
    patchPlan({
      items: [...pd.items, createPlanItem(pd.formKind, draft.department || 'กองสวัสดิการสังคม')],
    });
  }

  function duplicateItem(index: number) {
    const src = pd.items[index];
    if (!src) return;
    const copy: PlanItem = {
      ...src,
      id: `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      oldData: {...src.oldData},
      current: {...src.current},
    };
    const next = [...pd.items];
    next.splice(index + 1, 0, copy);
    patchPlan({items: next});
  }

  function removeItem(index: number) {
    const next = pd.items.filter((_, i) => i !== index);
    patchPlan({items: next});
  }

  const yearTotals = [0, 0, 0, 0, 0];
  if (!isCompare) {
    pd.items.forEach(it => {
      [it.current.y1, it.current.y2, it.current.y3, it.current.y4, it.current.y5].forEach((v, i) => {
        yearTotals[i] += parseBudgetCell(v);
      });
    });
  }

  return (
    <div className="wide" style={{display: 'flex', flexDirection: 'column', gap: 12}}>
      {pd.items.map((item, idx) => (
        <div
          key={item.id || idx}
          style={{
            padding: 12,
            borderRadius: 10,
            background: '#F8FAFC',
            border: '1px solid #CBD5E1',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
            <strong style={{fontSize: 13.5, color: '#0F172A'}}>
              {isP03 ? `ครุภัณฑ์ลำดับที่ ${idx + 1}` : `โครงการลำดับที่ ${idx + 1}`}
            </strong>
            <div style={{display: 'flex', gap: 6}}>
              <button
                type="button"
                className="text-button"
                onClick={() => duplicateItem(idx)}
                title="คัดลอกรายการนี้"
              >
                <Copy size={14} strokeWidth={1.75} />
                คัดลอก
              </button>
              {pd.items.length > 1 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => removeItem(idx)}
                  style={{color: '#B91C1C'}}
                >
                  <Trash2 size={14} strokeWidth={1.75} />
                  ลบ
                </button>
              )}
            </div>
          </div>

          {isCompare ? (
            <>
              <div
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
                  <strong style={{fontSize: 13, color: '#475569'}}>ของเดิม</strong>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => updateItem(idx, {current: {...item.oldData}})}
                  >
                    คัดลอกของเดิมไปช่องใหม่
                  </button>
                </div>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6}}>
                  <label style={{fontSize: 12}}>
                    หน้าที่เดิม
                    <input
                      maxLength={40}
                      value={item.oldRefPage}
                      onChange={e => updateItem(idx, {oldRefPage: e.target.value})}
                    />
                  </label>
                  <label style={{fontSize: 12}}>
                    ลำดับที่เดิม
                    <input
                      maxLength={40}
                      value={item.oldRefOrder}
                      onChange={e => updateItem(idx, {oldRefOrder: e.target.value})}
                    />
                  </label>
                  <label style={{fontSize: 12}}>
                    อ้างอิงฉบับเดิม
                    <input
                      maxLength={200}
                      value={item.oldRefEdition}
                      placeholder="เช่น ฉบับเพิ่มเติม ครั้งที่ 2/2569"
                      onChange={e => updateItem(idx, {oldRefEdition: e.target.value})}
                    />
                  </label>
                </div>
                <RowFields
                  row={item.oldData}
                  isP03={isP03}
                  years={pd.years}
                  onChange={patch => updateItem(idx, {oldData: {...item.oldData, ...patch}})}
                />
              </div>

              <div
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: '#FFFFFF',
                  border: '1px solid #93C5FD',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <strong style={{fontSize: 13, color: '#05386B'}}>{changeLabel}</strong>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6}}>
                  <label style={{fontSize: 12}}>
                    หน้าที่ใหม่
                    <input
                      maxLength={40}
                      value={item.newRefPage}
                      onChange={e => updateItem(idx, {newRefPage: e.target.value})}
                    />
                  </label>
                  <label style={{fontSize: 12}}>
                    ลำดับที่ใหม่
                    <input
                      maxLength={40}
                      value={item.newRefOrder}
                      onChange={e => updateItem(idx, {newRefOrder: e.target.value})}
                    />
                  </label>
                  <label style={{fontSize: 12}}>
                    ครั้งที่ใหม่
                    <input
                      maxLength={200}
                      value={item.newRefEdition}
                      placeholder={pd.roundNo || '1/2570'}
                      onChange={e => updateItem(idx, {newRefEdition: e.target.value})}
                    />
                  </label>
                </div>
                <RowFields
                  row={item.current}
                  isP03={isP03}
                  years={pd.years}
                  onChange={patch => updateItem(idx, {current: {...item.current, ...patch}})}
                />
              </div>
            </>
          ) : (
            <RowFields
              row={item.current}
              isP03={isP03}
              years={pd.years}
              onChange={patch => updateItem(idx, {current: {...item.current, ...patch}})}
            />
          )}
        </div>
      ))}

      <button type="button" className="secondary" onClick={addItem} style={{alignSelf: 'flex-start'}}>
        <Plus size={15} strokeWidth={1.75} />
        {isP03 ? 'เพิ่มรายการครุภัณฑ์' : 'เพิ่มรายการโครงการ'}
      </button>

      {!isCompare && (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            background: '#EEF2F6',
            border: '1px solid #CBD5E1',
            fontSize: 12.5,
            color: '#1E293B',
            fontVariantNumeric: 'tabular-nums',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <strong>รวมทั้งหมด {pd.items.length} {isP03 ? 'รายการ' : 'โครงการ'}</strong>
          {pd.years.map((yr, i) => (
            <span key={i}>
              ปี {yr}: <strong>{formatBudgetCell(yearTotals[i])}</strong>
            </span>
          ))}
        </div>
      )}

      <label>
        หมายเหตุท้ายตาราง {isCompare ? '(ระบุเหตุผลในการเปลี่ยนแปลง / แก้ไข)' : '(ถ้ามี)'}
        <textarea
          rows={2}
          maxLength={3000}
          value={pd.note}
          placeholder={
            pd.actionMode === 'edit'
              ? 'เช่น แก้ไขยุทธศาสตร์ โยกย้ายปีงบประมาณ แก้ไขชื่อโครงการที่พิมพ์ผิด'
              : pd.actionMode === 'change'
              ? 'เช่น เปลี่ยนแปลงเป้าหมาย งบประมาณเพิ่มขึ้น หรือเปลี่ยนแปลงสถานที่ดำเนินการ'
              : 'ระบุหมายเหตุเพิ่มเติม (เว้นว่างได้)'
          }
          onChange={e => patchPlan({note: e.target.value})}
        />
      </label>
    </div>
  );
}
