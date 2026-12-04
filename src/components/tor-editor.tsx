'use client';
import {useState} from 'react';
import {ArrowDown, ArrowUp, Plus, RotateCcw, Trash2} from 'lucide-react';
import type {Draft} from '@/lib/document';
import {
  DEFAULT_TOR_QUALIFICATIONS,
  formatTorBudgetText,
  formatTorDeliveryText,
  formatTorEvaluationText,
  formatTorPenaltyText,
  numberToThaiBahtText,
} from '@/lib/tor-defaults';
import {BodyEditor} from './body-editor';

type Props = {
  draft: Draft;
  onChange: (patch: Partial<Draft>) => void;
};

export function TorSectionsEditor({draft, onChange}: Props) {
  const t = draft.torDoc;
  const patchTor = (patch: Partial<Draft['torDoc']>) =>
    onChange({torDoc: {...t, ...patch}});

  const [customDelivery, setCustomDelivery] = useState(!!t.deliveryCustomText.trim());
  const [customEvaluation, setCustomEvaluation] = useState(!!t.evaluationCustomText.trim());
  const [customBudget, setCustomBudget] = useState(!!t.budgetCustomText.trim());
  const [customPenalty, setCustomPenalty] = useState(!!t.penaltyCustomText.trim());

  return (
    <div className="wide tor-doc-editor" style={{display: 'flex', flexDirection: 'column', gap: 10}}>
      <div className="agenda-card">
        <label htmlFor="tor-sec-1"><strong>1. ความเป็นมา</strong></label>
        <BodyEditor
          id="tor-sec-1"
          rows={4}
          value={t.background}
          onChange={background => patchTor({background})}
        />
      </div>

      <div className="agenda-card">
        <label htmlFor="tor-sec-2"><strong>2. วัตถุประสงค์</strong></label>
        <BodyEditor
          id="tor-sec-2"
          rows={4}
          value={t.objectives}
          onChange={objectives => patchTor({objectives})}
        />
      </div>

      <details className="agenda-card">
        <summary style={{cursor: 'pointer', fontWeight: 600}}>
          3. คุณสมบัติของผู้ยื่นราคา (มีข้อความมาตรฐาน 3.1–3.10 แล้ว · คลิกเพื่อแก้ไข)
        </summary>
        <div style={{marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6}}>
          <div style={{display: 'flex', justifyContent: 'flex-end'}}>
            <button
              type="button"
              className="secondary"
              style={{fontSize: 12, padding: '3px 8px'}}
              onClick={() => patchTor({qualifications: DEFAULT_TOR_QUALIFICATIONS})}
            >
              <RotateCcw size={13} />
              คืนค่ามาตรฐาน 3.1–3.10
            </button>
          </div>
          <BodyEditor
            id="tor-sec-3"
            rows={8}
            value={t.qualifications}
            onChange={qualifications => patchTor({qualifications})}
          />
        </div>
      </details>

      <div className="agenda-card" style={{display: 'flex', flexDirection: 'column', gap: 8}}>
        <strong>4. รายละเอียดคุณลักษณะเฉพาะของพัสดุที่จะดำเนินการจัดซื้อหรือขอบเขตของงาน</strong>
        <div>
          <label htmlFor="tor-sec-4-1">4.1 รายละเอียดคุณลักษณะเฉพาะ</label>
          <BodyEditor
            id="tor-sec-4-1"
            rows={5}
            value={t.specDetail}
            onChange={specDetail => patchTor({specDetail})}
          />
        </div>
        <div>
          <label htmlFor="tor-sec-4-2">4.2 เงื่อนไขเฉพาะ</label>
          <BodyEditor
            id="tor-sec-4-2"
            rows={6}
            value={t.specialConditions}
            onChange={specialConditions => patchTor({specialConditions})}
          />
        </div>
      </div>

      <div className="agenda-card" style={{display: 'flex', flexDirection: 'column', gap: 6}}>
        <div className="section-title">
          <strong>5. กำหนดเวลาส่งมอบพัสดุ/งาน</strong>
          <label className="check-label" style={{margin: 0, fontSize: 12}}>
            <input
              type="checkbox"
              checked={customDelivery}
              onChange={e => {
                const next = e.target.checked;
                setCustomDelivery(next);
                if (next && !t.deliveryCustomText.trim()) {
                  patchTor({deliveryCustomText: formatTorDeliveryText(t)});
                } else if (!next) {
                  patchTor({deliveryCustomText: ''});
                }
              }}
            />
            แก้ประโยคเอง
          </label>
        </div>
        {customDelivery ? (
          <textarea
            rows={2}
            maxLength={5000}
            value={t.deliveryCustomText}
            onChange={e => patchTor({deliveryCustomText: e.target.value})}
          />
        ) : (
          <div className="minutes-fields">
            <label>
              จำนวนวันส่งมอบ
              <input
                maxLength={60}
                value={t.deliveryDays}
                placeholder="90"
                onChange={e => patchTor({deliveryDays: e.target.value})}
              />
            </label>
            <label>
              ประเภทสัญญา
              <input
                list="tor-contract-kinds"
                maxLength={120}
                value={t.contractKind}
                placeholder="จ้าง / ซื้อ"
                onChange={e => patchTor({contractKind: e.target.value})}
              />
            </label>
          </div>
        )}
        <datalist id="tor-contract-kinds">
          <option value="จ้าง" />
          <option value="ซื้อ" />
          <option value="ซื้อขาย" />
          <option value="เช่า" />
        </datalist>
      </div>

      <div className="agenda-card" style={{display: 'flex', flexDirection: 'column', gap: 6}}>
        <div className="section-title">
          <strong>6. หลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ</strong>
          <label className="check-label" style={{margin: 0, fontSize: 12}}>
            <input
              type="checkbox"
              checked={customEvaluation}
              onChange={e => {
                const next = e.target.checked;
                setCustomEvaluation(next);
                if (next && !t.evaluationCustomText.trim()) {
                  patchTor({evaluationCustomText: formatTorEvaluationText(t)});
                } else if (!next) {
                  patchTor({evaluationCustomText: ''});
                }
              }}
            />
            แก้ประโยคเอง
          </label>
        </div>
        {customEvaluation ? (
          <textarea
            rows={2}
            maxLength={5000}
            value={t.evaluationCustomText}
            onChange={e => patchTor({evaluationCustomText: e.target.value})}
          />
        ) : (
          <label>
            เกณฑ์การพิจารณา
            <input
              list="tor-eval-criteria"
              maxLength={300}
              value={t.evaluationCriteria}
              placeholder="เกณฑ์ราคา"
              onChange={e => patchTor({evaluationCriteria: e.target.value})}
            />
          </label>
        )}
        <datalist id="tor-eval-criteria">
          <option value="เกณฑ์ราคา" />
          <option value="เกณฑ์ราคาประกอบเกณฑ์อื่น" />
        </datalist>
      </div>

      <div className="agenda-card" style={{display: 'flex', flexDirection: 'column', gap: 6}}>
        <div className="section-title">
          <strong>7. วงเงินงบประมาณ/วงเงินที่ได้รับจัดสรร</strong>
          <label className="check-label" style={{margin: 0, fontSize: 12}}>
            <input
              type="checkbox"
              checked={customBudget}
              onChange={e => {
                const next = e.target.checked;
                setCustomBudget(next);
                if (next && !t.budgetCustomText.trim()) {
                  patchTor({budgetCustomText: formatTorBudgetText(t)});
                } else if (!next) {
                  patchTor({budgetCustomText: ''});
                }
              }}
            />
            แก้ประโยคเอง
          </label>
        </div>
        {customBudget ? (
          <textarea
            rows={2}
            maxLength={5000}
            value={t.budgetCustomText}
            onChange={e => patchTor({budgetCustomText: e.target.value})}
          />
        ) : (
          <div className="minutes-fields">
            <label>
              จำนวนเงิน (บาท)
              <input
                maxLength={80}
                value={t.budgetAmount}
                placeholder="เช่น 129,845.00"
                onChange={e => {
                  const val = e.target.value;
                  const autoText = numberToThaiBahtText(val);
                  patchTor({
                    budgetAmount: val,
                    ...(autoText ? {budgetAmountText: autoText} : {}),
                  });
                }}
              />
            </label>
            <label>
              ตัวอักษร (แปลงอัตโนมัติ / แก้ได้)
              <input
                maxLength={500}
                value={t.budgetAmountText}
                placeholder="หนึ่งแสนสองหมื่นเก้าพันแปดร้อยสี่สิบห้าบาทถ้วน"
                onChange={e => patchTor({budgetAmountText: e.target.value})}
              />
            </label>
          </div>
        )}
      </div>

      <div className="agenda-card">
        <label htmlFor="tor-sec-8"><strong>8. งวดงานและการจ่ายเงิน</strong></label>
        <BodyEditor
          id="tor-sec-8"
          rows={3}
          value={t.paymentTerms}
          onChange={paymentTerms => patchTor({paymentTerms})}
        />
      </div>

      <div className="agenda-card" style={{display: 'flex', flexDirection: 'column', gap: 6}}>
        <div className="section-title">
          <strong>9. อัตราค่าปรับ</strong>
          <label className="check-label" style={{margin: 0, fontSize: 12}}>
            <input
              type="checkbox"
              checked={customPenalty}
              onChange={e => {
                const next = e.target.checked;
                setCustomPenalty(next);
                if (next && !t.penaltyCustomText.trim()) {
                  patchTor({penaltyCustomText: formatTorPenaltyText(t)});
                } else if (!next) {
                  patchTor({penaltyCustomText: ''});
                }
              }}
            />
            แก้ประโยคเอง
          </label>
        </div>
        {customPenalty ? (
          <textarea
            rows={2}
            maxLength={5000}
            value={t.penaltyCustomText}
            onChange={e => patchTor({penaltyCustomText: e.target.value})}
          />
        ) : (
          <div className="minutes-fields">
            <label>
              คิดค่าปรับเป็น
              <input
                maxLength={100}
                value={t.penaltyUnit}
                placeholder="รายวัน"
                onChange={e => patchTor({penaltyUnit: e.target.value})}
              />
            </label>
            <label>
              อัตราร้อยละ
              <input
                maxLength={40}
                value={t.penaltyRate}
                placeholder="0.10"
                onChange={e => patchTor({penaltyRate: e.target.value})}
              />
            </label>
            <label>
              ของราคา
              <input
                maxLength={120}
                value={t.penaltyTarget}
                placeholder="งานจ้าง / สิ่งของ"
                onChange={e => patchTor({penaltyTarget: e.target.value})}
              />
            </label>
            <label>
              ไม่ต่ำกว่าวันละ (บาท)
              <input
                maxLength={60}
                value={t.penaltyMinPerDay}
                placeholder="100.00"
                onChange={e => patchTor({penaltyMinPerDay: e.target.value})}
              />
            </label>
          </div>
        )}
      </div>

      <div className="agenda-card">
        <label htmlFor="tor-sec-10"><strong>10. การกำหนดระยะเวลารับประกันความชำรุดบกพร่อง</strong></label>
        <textarea
          id="tor-sec-10"
          rows={2}
          maxLength={5000}
          value={t.warrantyTerms}
          onChange={e => patchTor({warrantyTerms: e.target.value})}
        />
      </div>
    </div>
  );
}

export function TorSignersEditor({draft, onChange}: Props) {
  const t = draft.torDoc;
  const signers = t.signers;
  const setSigners = (next: Draft['torDoc']['signers']) =>
    onChange({torDoc: {...t, signers: next}});
  const edit = (index: number, patch: Partial<Draft['torDoc']['signers'][number]>) =>
    setSigners(signers.map((s, i) => (i === index ? {...s, ...patch} : s)));
  const move = (index: number, offset: number) => {
    const to = index + offset;
    if (to < 0 || to >= signers.length) return;
    const next = [...signers];
    [next[index], next[to]] = [next[to], next[index]];
    setSigners(next);
  };

  return (
    <div className="wide" style={{display: 'flex', flexDirection: 'column', gap: 8}}>
      <div className="section-title">
        <strong>ผู้ลงนามรับรองร่าง TOR ท้ายกระดาษทุกหน้า ({signers.length} คน)</strong>
        <button
          type="button"
          className="secondary"
          disabled={signers.length >= 12}
          onClick={() => setSigners([...signers, {name: '', role: 'กรรมการ', position: ''}])}
        >
          <Plus size={15} />
          เพิ่มผู้ลงนาม
        </button>
      </div>
      {signers.map((s, i) => (
        <section className="agenda-card" key={i} aria-label={`ผู้ลงนามรับรองคนที่ ${i + 1}`}>
          <div className="section-title">
            <strong>ผู้ลงนามที่ {i + 1}</strong>
            <div className="agenda-actions">
              <button
                type="button"
                className="secondary"
                aria-label={`เลื่อนผู้ลงนามที่ ${i + 1} ขึ้น`}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <ArrowUp size={15} />
              </button>
              <button
                type="button"
                className="secondary"
                aria-label={`เลื่อนผู้ลงนามที่ ${i + 1} ลง`}
                disabled={i === signers.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown size={15} />
              </button>
              <button
                type="button"
                className="secondary"
                aria-label={`ลบผู้ลงนามที่ ${i + 1}`}
                onClick={() => setSigners(signers.filter((_, idx) => idx !== i))}
              >
                <Trash2 size={15} />
              </button>
            </div>
          </div>
          <div className="minutes-fields">
            <label>
              ชื่อ–นามสกุล
              <input
                maxLength={300}
                value={s.name}
                placeholder="เช่น นายกิตติศักดิ์ ภิรมย์"
                onChange={e => edit(i, {name: e.target.value})}
              />
            </label>
            <label>
              บทบาท (แสดงท้ายบรรทัดลงชื่อ)
              <input
                list="tor-signer-roles"
                maxLength={200}
                value={s.role}
                placeholder="ประธานกรรมการ / กรรมการ"
                onChange={e => edit(i, {role: e.target.value})}
              />
            </label>
          </div>
          <label>
            ตำแหน่งราชการ (ถ้ามี)
            <input
              maxLength={400}
              value={s.position}
              placeholder="เว้นว่างได้ เช่น ผู้อำนวยการกองช่าง"
              onChange={e => edit(i, {position: e.target.value})}
            />
          </label>
        </section>
      ))}
      <datalist id="tor-signer-roles">
        <option value="ประธานกรรมการ" />
        <option value="กรรมการ" />
        <option value="กรรมการและเลขานุการ" />
        <option value="เจ้าหน้าที่กำหนดคุณลักษณะเฉพาะฯ" />
      </datalist>
    </div>
  );
}
