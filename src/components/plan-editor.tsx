'use client';

import {useState} from 'react';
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
import {
  ALL_WORK_PLANS,
  CHALONG_STRATEGIES,
  NATIONAL_STRATEGIES,
  NESDP13_MILESTONES,
  OFFICIAL_LAO_WORK_PLANS,
  P03_ASSET_CATEGORIES,
  P03_STRATEGIES,
  PHUKET_LOCAL_STRATEGIES,
  PHUKET_PROVINCE_STRATEGIES,
  SDG_GOALS,
  matchChalongStrategy,
  matchLocalProvinceId,
  matchNationalId,
  matchNesdpId,
  matchP03AssetCategory,
  matchProvinceId,
} from '@/lib/plan-strategies';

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
  const [showAllOptions, setShowAllOptions] = useState(false);
  const patchPlan = (patch: Partial<PlanDoc>) => onChange({planDoc: {...pd, ...patch}});

  const natId = matchNationalId(pd.nationalStrategy);
  const nesdpId = matchNesdpId(pd.nesdpMilestone);
  const provId = matchProvinceId(pd.provinceStrategy);
  const localProvId = matchLocalProvinceId(pd.localProvinceStrategy);
  const chalongMatch = matchChalongStrategy(pd.municipalityStrategy);

  const filteredNesdp = !showAllOptions && natId
    ? NESDP13_MILESTONES.filter(m => m.nationalIds.includes(natId))
    : NESDP13_MILESTONES;

  const filteredSdgs = !showAllOptions && (nesdpId || natId)
    ? SDG_GOALS.filter(g => {
        if (nesdpId) return g.nesdpIds.includes(nesdpId);
        return natId ? g.nationalIds.includes(natId) : true;
      })
    : SDG_GOALS;

  const filteredProvince = !showAllOptions && natId
    ? PHUKET_PROVINCE_STRATEGIES.filter(p => p.nationalIds.includes(natId))
    : PHUKET_PROVINCE_STRATEGIES;

  const filteredLocalProvince = !showAllOptions && (provId || natId)
    ? PHUKET_LOCAL_STRATEGIES.filter(lp => {
        const matchNat = !natId || lp.nationalIds.includes(natId);
        const matchProv = !provId || lp.provinceIds.includes(provId);
        return matchNat && matchProv;
      })
    : PHUKET_LOCAL_STRATEGIES;

  const filteredChalong = !showAllOptions && (localProvId || natId)
    ? CHALONG_STRATEGIES.filter(cs => {
        const matchLocal = !localProvId || cs.localProvinceIds.includes(localProvId);
        const matchNat = !natId || cs.nationalIds.includes(natId);
        return matchLocal && matchNat;
      })
    : CHALONG_STRATEGIES;

  const filteredSubStrategies = !showAllOptions && chalongMatch
    ? chalongMatch.subStrategies
    : Array.from(new Set(CHALONG_STRATEGIES.flatMap(s => s.subStrategies)));

  const filteredWorkPlans = !showAllOptions && chalongMatch
    ? chalongMatch.workPlans
    : ALL_WORK_PLANS;

  const p03CategoryMatch = matchP03AssetCategory(pd.assetCategory);
  const filteredP03Strategies = !showAllOptions && p03CategoryMatch
    ? P03_STRATEGIES.filter(s => p03CategoryMatch.strategyIds.includes(s.id))
    : P03_STRATEGIES;
  const filteredP03WorkPlans = !showAllOptions && p03CategoryMatch
    ? p03CategoryMatch.workPlans
    : OFFICIAL_LAO_WORK_PLANS;

  function handleSelectP03Category(val: string) {
    const matched = matchP03AssetCategory(val);
    const patch: Partial<PlanDoc> = {assetCategory: val};
    if (matched && !showAllOptions) {
      const validStrats = P03_STRATEGIES.filter(s => matched.strategyIds.includes(s.id)).map(s => s.label);
      if (pd.assetStrategy && !validStrats.includes(pd.assetStrategy)) {
        patch.assetStrategy = validStrats[0] || '';
      } else if (!pd.assetStrategy) {
        patch.assetStrategy = validStrats[0] || '';
      }
      if (pd.assetWorkPlan && !matched.workPlans.includes(pd.assetWorkPlan)) {
        patch.assetWorkPlan = matched.workPlans[0] || '';
      }
    }
    patchPlan(patch);
  }

  function handleSelectNational(val: string) {
    const nextNat = matchNationalId(val);
    const patch: Partial<PlanDoc> = {nationalStrategy: val};
    if (nextNat && !showAllOptions) {
      const validNesdp = NESDP13_MILESTONES.filter(m => m.nationalIds.includes(nextNat));
      if (pd.nesdpMilestone && !validNesdp.some(m => m.label === pd.nesdpMilestone)) {
        patch.nesdpMilestone = '';
      }
      const validSdgs = SDG_GOALS.filter(g => g.nationalIds.includes(nextNat));
      if (pd.sdgGoal && !validSdgs.some(g => g.label === pd.sdgGoal)) {
        patch.sdgGoal = '';
      }
      const validProv = PHUKET_PROVINCE_STRATEGIES.filter(p => p.nationalIds.includes(nextNat));
      if (pd.provinceStrategy && !validProv.some(p => p.label === pd.provinceStrategy)) {
        patch.provinceStrategy = '';
      }
      const validLocal = PHUKET_LOCAL_STRATEGIES.filter(lp => lp.nationalIds.includes(nextNat));
      if (pd.localProvinceStrategy && !validLocal.some(lp => lp.label === pd.localProvinceStrategy)) {
        patch.localProvinceStrategy = '';
      }
      const validChalong = CHALONG_STRATEGIES.filter(cs => cs.nationalIds.includes(nextNat));
      if (pd.municipalityStrategy && !validChalong.some(cs => cs.label === pd.municipalityStrategy)) {
        patch.municipalityStrategy = '';
        patch.strategySub = '';
        patch.workPlan = '';
      }
    }
    patchPlan(patch);
  }

  function handleSelectNesdp(val: string) {
    const nextNesdp = matchNesdpId(val);
    const patch: Partial<PlanDoc> = {nesdpMilestone: val};
    if (nextNesdp && !showAllOptions) {
      const validSdgs = SDG_GOALS.filter(g => g.nesdpIds.includes(nextNesdp));
      if (pd.sdgGoal && !validSdgs.some(g => g.label === pd.sdgGoal)) {
        patch.sdgGoal = '';
      }
    }
    patchPlan(patch);
  }

  function handleSelectProvince(val: string) {
    const nextProv = matchProvinceId(val);
    const patch: Partial<PlanDoc> = {provinceStrategy: val};
    if (nextProv && !showAllOptions) {
      const validLocal = PHUKET_LOCAL_STRATEGIES.filter(lp => lp.provinceIds.includes(nextProv));
      if (pd.localProvinceStrategy && !validLocal.some(lp => lp.label === pd.localProvinceStrategy)) {
        patch.localProvinceStrategy = '';
      }
    }
    patchPlan(patch);
  }

  function handleSelectChalong(val: string) {
    const nextChalong = matchChalongStrategy(val);
    const patch: Partial<PlanDoc> = {municipalityStrategy: val};
    if (nextChalong && !showAllOptions) {
      if (pd.strategySub && !nextChalong.subStrategies.includes(pd.strategySub)) {
        patch.strategySub = nextChalong.subStrategies[0] || '';
      }
      if (pd.workPlan && !nextChalong.workPlans.includes(pd.workPlan)) {
        patch.workPlan = nextChalong.workPlans[0] || '';
      }
    }
    patchPlan(patch);
  }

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
          <div
            className="wide"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              padding: '6px 10px',
              borderRadius: 8,
              background: '#EEF2F6',
              border: '1px solid #CBD5E1',
              fontSize: 12.5,
              color: '#334155',
            }}
          >
            <strong>ความเชื่อมโยงยุทธศาสตร์ ก. – จ. (กรองรายการที่สอดคล้องอัตโนมัติ)</strong>
            <label style={{display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer', fontSize: 12}}>
              <input
                type="checkbox"
                checked={showAllOptions}
                onChange={e => setShowAllOptions(e.target.checked)}
                style={{width: 14, height: 14, margin: 0}}
              />
              แสดงตัวเลือกทั้งหมด (ไม่กรอง)
            </label>
          </div>

          <label className="wide">
            ก. ยุทธศาสตร์ชาติ 20 ปี ยุทธศาสตร์ที่
            <select
              value={NATIONAL_STRATEGIES.some(o => o.label === pd.nationalStrategy) ? pd.nationalStrategy : ''}
              onChange={e => {
                if (e.target.value) handleSelectNational(e.target.value);
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกยุทธศาสตร์ชาติ 20 ปี (6 ด้าน) --</option>
              {NATIONAL_STRATEGIES.map(o => (
                <option key={o.id} value={o.label}>{o.label}</option>
              ))}
            </select>
            <input
              maxLength={500}
              value={pd.nationalStrategy}
              placeholder="เลือกด้านบน หรือพิมพ์แก้ไขเพิ่มเติมได้"
              onChange={e => handleSelectNational(e.target.value)}
            />
          </label>

          <label className="wide">
            ข. แผนพัฒนาเศรษฐกิจและสังคมแห่งชาติ ฉบับที่ 13 หมุดหมายที่{' '}
            <span style={{fontSize: 11.5, color: '#05386B', fontWeight: 600}}>
              ({filteredNesdp.length}/{NESDP13_MILESTONES.length} หมุดหมายที่เกี่ยวข้อง)
            </span>
            <select
              value={filteredNesdp.some(o => o.label === pd.nesdpMilestone) ? pd.nesdpMilestone : ''}
              onChange={e => {
                if (e.target.value) handleSelectNesdp(e.target.value);
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกหมุดหมายแผนฯ 13 ที่สอดคล้อง --</option>
              {filteredNesdp.map(o => (
                <option key={o.id} value={o.label}>{o.label}</option>
              ))}
            </select>
            <input
              maxLength={500}
              value={pd.nesdpMilestone}
              placeholder="เลือกด้านบน หรือพิมพ์แก้ไขเพิ่มเติมได้"
              onChange={e => handleSelectNesdp(e.target.value)}
            />
          </label>

          <label className="wide">
            ค. Sustainable Development Goals : SDGs เป้าหมายที่{' '}
            <span style={{fontSize: 11.5, color: '#05386B', fontWeight: 600}}>
              ({filteredSdgs.length}/{SDG_GOALS.length} เป้าหมายที่เกี่ยวข้อง)
            </span>
            <select
              value={filteredSdgs.some(o => o.label === pd.sdgGoal) ? pd.sdgGoal : ''}
              onChange={e => {
                if (e.target.value) patchPlan({sdgGoal: e.target.value});
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกเป้าหมาย SDGs ที่สอดคล้อง --</option>
              {filteredSdgs.map(o => (
                <option key={o.id} value={o.label}>{o.label}</option>
              ))}
            </select>
            <input
              maxLength={500}
              value={pd.sdgGoal}
              placeholder="เลือกด้านบน หรือพิมพ์แก้ไขเพิ่มเติมได้"
              onChange={e => patchPlan({sdgGoal: e.target.value})}
            />
          </label>

          <label className="wide">
            ง. ยุทธศาสตร์จังหวัดภูเก็ต ยุทธศาสตร์ที่{' '}
            <span style={{fontSize: 11.5, color: '#05386B', fontWeight: 600}}>
              ({filteredProvince.length}/{PHUKET_PROVINCE_STRATEGIES.length} ประเด็นที่เกี่ยวข้อง)
            </span>
            <select
              value={filteredProvince.some(o => o.label === pd.provinceStrategy) ? pd.provinceStrategy : ''}
              onChange={e => {
                if (e.target.value) handleSelectProvince(e.target.value);
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกยุทธศาสตร์จังหวัดภูเก็ตที่สอดคล้อง --</option>
              {filteredProvince.map(o => (
                <option key={o.id} value={o.label}>{o.label}</option>
              ))}
            </select>
            <input
              maxLength={500}
              value={pd.provinceStrategy}
              placeholder="เลือกด้านบน หรือพิมพ์แก้ไขเพิ่มเติมได้"
              onChange={e => handleSelectProvince(e.target.value)}
            />
          </label>

          <label className="wide">
            จ. ยุทธศาสตร์การพัฒนาของ อปท.ในเขตจังหวัดภูเก็ต ยุทธศาสตร์ที่{' '}
            <span style={{fontSize: 11.5, color: '#05386B', fontWeight: 600}}>
              ({filteredLocalProvince.length}/{PHUKET_LOCAL_STRATEGIES.length} ด้านที่เกี่ยวข้อง)
            </span>
            <select
              value={filteredLocalProvince.some(o => o.label === pd.localProvinceStrategy) ? pd.localProvinceStrategy : ''}
              onChange={e => {
                if (e.target.value) patchPlan({localProvinceStrategy: e.target.value});
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกยุทธศาสตร์ อปท. จังหวัดภูเก็ตที่สอดคล้อง --</option>
              {filteredLocalProvince.map(o => (
                <option key={o.id} value={o.label}>{o.label}</option>
              ))}
            </select>
            <input
              maxLength={500}
              value={pd.localProvinceStrategy}
              placeholder="เลือกด้านบน หรือพิมพ์แก้ไขเพิ่มเติมได้"
              onChange={e => patchPlan({localProvinceStrategy: e.target.value})}
            />
          </label>

          <label className="wide">
            {pd.actionMode === 'edit' ? '(ของเดิม) ยุทธศาสตร์เทศบาลที่' : 'ยุทธศาสตร์เทศบาลที่'}{' '}
            <span style={{fontSize: 11.5, color: '#05386B', fontWeight: 600}}>
              ({filteredChalong.length}/{CHALONG_STRATEGIES.length} ด้านที่เกี่ยวข้อง)
            </span>
            <select
              value={filteredChalong.some(o => o.label === pd.municipalityStrategy) ? pd.municipalityStrategy : ''}
              onChange={e => {
                if (e.target.value) handleSelectChalong(e.target.value);
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกยุทธศาสตร์เทศบาลตำบลฉลอง --</option>
              {filteredChalong.map(o => (
                <option key={o.id} value={o.label}>{o.label}</option>
              ))}
            </select>
            <input
              maxLength={500}
              value={pd.municipalityStrategy}
              placeholder="เลือกด้านบน หรือพิมพ์แก้ไขเพิ่มเติมได้"
              onChange={e => handleSelectChalong(e.target.value)}
            />
          </label>

          {pd.actionMode === 'edit' && (
            <label className="wide">
              (ขอแก้ไขเป็น) ยุทธศาสตร์เทศบาลที่
              <select
                value={CHALONG_STRATEGIES.some(o => o.label === pd.municipalityStrategyNew) ? pd.municipalityStrategyNew : ''}
                onChange={e => {
                  if (e.target.value) patchPlan({municipalityStrategyNew: e.target.value});
                }}
                style={{marginBottom: 4}}
              >
                <option value="">-- เลือกยุทธศาสตร์เทศบาลใหม่ --</option>
                {CHALONG_STRATEGIES.map(o => (
                  <option key={o.id} value={o.label}>{o.label}</option>
                ))}
              </select>
              <input
                maxLength={500}
                value={pd.municipalityStrategyNew}
                onChange={e => patchPlan({municipalityStrategyNew: e.target.value})}
              />
            </label>
          )}

          <label className="wide">
            1.1 กลยุทธ์
            <select
              value={filteredSubStrategies.includes(pd.strategySub) ? pd.strategySub : ''}
              onChange={e => {
                if (e.target.value) patchPlan({strategySub: e.target.value});
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกกลยุทธ์ที่สอดคล้อง --</option>
              {filteredSubStrategies.map((sub, i) => (
                <option key={i} value={sub}>{sub}</option>
              ))}
            </select>
            <input
              maxLength={500}
              value={pd.strategySub}
              placeholder="เลือกด้านบน หรือพิมพ์แก้ไขเพิ่มเติมได้"
              onChange={e => patchPlan({strategySub: e.target.value})}
            />
          </label>

          <label className="wide">
            (1) แผนงาน
            <select
              value={filteredWorkPlans.includes(pd.workPlan) ? pd.workPlan : ''}
              onChange={e => {
                if (e.target.value) patchPlan({workPlan: e.target.value});
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกแผนงานที่สอดคล้อง --</option>
              {filteredWorkPlans.map((wp, i) => (
                <option key={i} value={wp}>{wp}</option>
              ))}
            </select>
            <input
              maxLength={500}
              value={pd.workPlan}
              placeholder="เลือกด้านบน หรือพิมพ์แก้ไขเพิ่มเติมได้"
              onChange={e => patchPlan({workPlan: e.target.value})}
            />
          </label>
        </>
      ) : (
        <>
          <div
            className="wide"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              padding: '6px 10px',
              borderRadius: 8,
              background: '#EEF2F6',
              border: '1px solid #CBD5E1',
              fontSize: 12.5,
              color: '#334155',
            }}
          >
            <strong>ชุดข้อความมาตรฐาน ผ.03 (มท 0808.2/ว 1095 · 19 ประเภทครุภัณฑ์)</strong>
            <label style={{display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer', fontSize: 12}}>
              <input
                type="checkbox"
                checked={showAllOptions}
                onChange={e => setShowAllOptions(e.target.checked)}
                style={{width: 14, height: 14, margin: 0}}
              />
              แสดงตัวเลือกทั้งหมด (ไม่กรอง)
            </label>
          </div>

          <label className="wide">
            1. ประเภทครุภัณฑ์
            <select
              value={P03_ASSET_CATEGORIES.some(c => c.label === pd.assetCategory) ? pd.assetCategory : ''}
              onChange={e => {
                if (e.target.value) handleSelectP03Category(e.target.value);
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกประเภทครุภัณฑ์ตามระเบียบ (19 ประเภท) --</option>
              {P03_ASSET_CATEGORIES.map(c => (
                <option key={c.id} value={c.label}>
                  {c.label} ({c.examples})
                </option>
              ))}
            </select>
            <input
              maxLength={500}
              value={pd.assetCategory}
              placeholder="เลือกด้านบน หรือพิมพ์แก้ไขเพิ่มเติมได้ เช่น ครุภัณฑ์สำนักงาน / ครุภัณฑ์คอมพิวเตอร์หรืออิเล็กทรอนิกส์"
              onChange={e => handleSelectP03Category(e.target.value)}
            />
          </label>

          <label className="wide">
            1.1 กลยุทธ์{' '}
            <span style={{fontSize: 11.5, color: '#05386B', fontWeight: 600}}>
              ({filteredP03Strategies.length}/{P03_STRATEGIES.length} กลยุทธ์ที่เกี่ยวข้อง)
            </span>
            <select
              value={filteredP03Strategies.some(s => s.label === pd.assetStrategy) ? pd.assetStrategy : ''}
              onChange={e => {
                if (e.target.value) patchPlan({assetStrategy: e.target.value});
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกกลยุทธ์ที่สอดคล้องกับประเภทครุภัณฑ์ --</option>
              {filteredP03Strategies.map(s => (
                <option key={s.id} value={s.label}>{s.label}</option>
              ))}
            </select>
            <input
              maxLength={500}
              value={pd.assetStrategy}
              placeholder="เลือกด้านบน หรือพิมพ์แก้ไขเพิ่มเติมได้"
              onChange={e => patchPlan({assetStrategy: e.target.value})}
            />
          </label>

          <label className="wide">
            (1) แผนงาน{' '}
            <span style={{fontSize: 11.5, color: '#05386B', fontWeight: 600}}>
              ({filteredP03WorkPlans.length}/{OFFICIAL_LAO_WORK_PLANS.length} แผนงานที่เกี่ยวข้อง)
            </span>
            <select
              value={filteredP03WorkPlans.includes(pd.assetWorkPlan) ? pd.assetWorkPlan : ''}
              onChange={e => {
                if (e.target.value) patchPlan({assetWorkPlan: e.target.value});
              }}
              style={{marginBottom: 4}}
            >
              <option value="">-- เลือกแผนงานมาตรฐาน อปท. (มท 0808.2/ว 1095) --</option>
              {filteredP03WorkPlans.map((wp, i) => (
                <option key={i} value={wp}>{wp}</option>
              ))}
            </select>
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
