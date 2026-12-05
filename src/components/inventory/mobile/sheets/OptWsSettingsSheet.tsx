'use client';
import {useState} from 'react';
import {Save, X} from 'lucide-react';
import type {OptWsAgencyMeta, StaffMember} from '@/lib/inventory/types';

interface Props {
  initial: OptWsAgencyMeta;
  staffDirectory?: readonly StaffMember[];
  busy: boolean;
  onSave: (next: OptWsAgencyMeta) => Promise<void>;
  onClose: () => void;
}

export function OptWsSettingsSheet({initial, staffDirectory = [], busy, onSave, onClose}: Props) {
  const [form, setForm] = useState<OptWsAgencyMeta>({
    ...initial,
    defaultIssuerName: initial.defaultIssuerName || 'นางสาววีนัส ลิมปนะวิทย์',
    defaultIssuerPosition: initial.defaultIssuerPosition || 'ผู้ช่วยเจ้าพนักงานธุรการ',
  });
  const [error, setError] = useState('');
  const activeStaff = staffDirectory.filter(s => s.isActive !== false);

  function setField<K extends keyof OptWsAgencyMeta>(key: K, value: OptWsAgencyMeta[K]) {
    setForm(prev => ({...prev, [key]: value}));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await onSave(form);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกตั้งค่าไม่สำเร็จ');
    }
  }

  return (
    <div
      className="mi-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ตั้งค่าหัวแบบฟอร์มและผู้ลงนาม"
      data-testid="optws-settings-sheet"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="mi-sheet" onSubmit={handleSubmit}>
        <div className="mi-sheet-handle" aria-hidden="true" />
        <div className="mi-sheet-head">
          <h2>ตั้งค่าหัวแบบฟอร์ม &amp; ผู้ลงนาม 4 ตำแหน่ง</h2>
          <button type="button" className="mi-icon-btn" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>
        </div>

        <div className="mi-sheet-body">
          {error && <div className="mi-toast mi-toast-err">{error}</div>}

          <div style={{fontSize: '0.76rem', fontWeight: 700, color: '#52525b'}}>
            ข้อมูลหน่วยงาน (แบบ อปท. - วส. และบัญชีวัสดุ)
          </div>

          <div className="mi-field">
            <label htmlFor="optws-div">ชื่อหน่วยงาน / กอง</label>
            <input
              id="optws-div"
              value={form.divisionName}
              onChange={e => setField('divisionName', e.target.value)}
              placeholder="กองสวัสดิการสังคม"
            />
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
            <div className="mi-field">
              <label htmlFor="optws-org">องค์กรปกครองส่วนท้องถิ่น</label>
              <input
                id="optws-org"
                value={form.localOrgName}
                onChange={e => setField('localOrgName', e.target.value)}
                placeholder="เทศบาลตำบลฉลอง"
              />
            </div>
            <div className="mi-field">
              <label htmlFor="optws-parent">ส่วนราชการ (บัญชีวัสดุ)</label>
              <input
                id="optws-parent"
                value={form.parentGovName}
                onChange={e => setField('parentGovName', e.target.value)}
                placeholder="เทศบาลตำบลฉลอง"
              />
            </div>
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr 0.8fr', gap: 8}}>
            <div className="mi-field">
              <label htmlFor="optws-dist">อำเภอ</label>
              <input
                id="optws-dist"
                value={form.district}
                onChange={e => setField('district', e.target.value)}
              />
            </div>
            <div className="mi-field">
              <label htmlFor="optws-prov">จังหวัด</label>
              <input
                id="optws-prov"
                value={form.province}
                onChange={e => setField('province', e.target.value)}
              />
            </div>
            <div className="mi-field">
              <label htmlFor="optws-zip">รหัส ปณ.</label>
              <input
                id="optws-zip"
                value={form.postalCode}
                onChange={e => setField('postalCode', e.target.value)}
              />
            </div>
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
            <div className="mi-field">
              <label htmlFor="optws-coord">เจ้าหน้าที่ประสานงาน</label>
              <input
                id="optws-coord"
                value={form.coordinatorName}
                onChange={e => setField('coordinatorName', e.target.value)}
              />
            </div>
            <div className="mi-field">
              <label htmlFor="optws-coord-pos">ตำแหน่งผู้ประสานงาน</label>
              <input
                id="optws-coord-pos"
                value={form.coordinatorPosition}
                onChange={e => setField('coordinatorPosition', e.target.value)}
              />
            </div>
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
            <div className="mi-field">
              <label htmlFor="optws-phone">โทรศัพท์</label>
              <input
                id="optws-phone"
                value={form.phone}
                onChange={e => setField('phone', e.target.value)}
              />
            </div>
            <div className="mi-field">
              <label htmlFor="optws-fax">โทรสาร</label>
              <input
                id="optws-fax"
                value={form.fax}
                onChange={e => setField('fax', e.target.value)}
              />
            </div>
          </div>

          <div style={{fontSize: '0.76rem', fontWeight: 700, color: '#52525b', marginTop: 4}}>
            ผู้ลงนาม 4 ตำแหน่ง (ท้ายแบบ อปท. - วส.)
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
            <div className="mi-field">
              <label htmlFor="optws-prep">1. ผู้จัดทำ</label>
              <input
                id="optws-prep"
                value={form.preparerName}
                onChange={e => setField('preparerName', e.target.value)}
              />
            </div>
            <div className="mi-field">
              <label htmlFor="optws-prep-pos">ตำแหน่งผู้จัดทำ</label>
              <input
                id="optws-prep-pos"
                value={form.preparerPosition}
                onChange={e => setField('preparerPosition', e.target.value)}
              />
            </div>
          </div>

          <div className="mi-field">
            <label htmlFor="optws-fin">2. ผู้อำนวยการกองคลัง</label>
            <input
              id="optws-fin"
              value={form.financeDirectorName}
              onChange={e => setField('financeDirectorName', e.target.value)}
              placeholder="เว้นว่างหากลงชื่อด้วยลายมือ"
            />
          </div>

          <div className="mi-field">
            <label htmlFor="optws-clerk">3. ปลัดองค์กรปกครองส่วนท้องถิ่น</label>
            <input
              id="optws-clerk"
              value={form.clerkName}
              onChange={e => setField('clerkName', e.target.value)}
            />
          </div>

          <div className="mi-field">
            <label htmlFor="optws-exec">4. ผู้บริหารองค์กรปกครองส่วนท้องถิ่น</label>
            <input
              id="optws-exec"
              value={form.executiveName}
              onChange={e => setField('executiveName', e.target.value)}
            />
          </div>

          <div style={{fontSize: '0.76rem', fontWeight: 700, color: '#52525b', marginTop: 8}}>
            ผู้จ่ายวัสดุเริ่มต้น (สำหรับใบเบิกวัสดุใหม่ — ไม่กระทบใบเบิกเก่า)
          </div>

          {activeStaff.length > 0 && (
            <div style={{display: 'flex', flexWrap: 'wrap', gap: 6}}>
              {activeStaff.map(s => {
                const selected = form.defaultIssuerName === s.fullName;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`mi-chip ${selected ? 'is-active' : ''}`}
                    style={{
                      padding: '4px 10px',
                      fontSize: '0.78rem',
                      borderRadius: 999,
                      border: selected ? '1px solid #05386B' : '1px solid #CBD5E1',
                      background: selected ? '#05386B' : '#F8FAFC',
                      color: selected ? '#FFFFFF' : '#334155',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      setField('defaultIssuerName', s.fullName);
                      setField('defaultIssuerPosition', s.position);
                    }}
                  >
                    {s.nickname || s.fullName}
                  </button>
                );
              })}
            </div>
          )}

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
            <div className="mi-field">
              <label htmlFor="optws-issuer">ชื่อผู้จ่ายวัสดุ (ค่าเริ่มต้น)</label>
              <input
                id="optws-issuer"
                value={form.defaultIssuerName ?? ''}
                onChange={e => setField('defaultIssuerName', e.target.value)}
                placeholder="นางสาววีนัส ลิมปนะวิทย์"
              />
            </div>
            <div className="mi-field">
              <label htmlFor="optws-issuer-pos">ตำแหน่งผู้จ่ายวัสดุ</label>
              <input
                id="optws-issuer-pos"
                value={form.defaultIssuerPosition ?? ''}
                onChange={e => setField('defaultIssuerPosition', e.target.value)}
                placeholder="ผู้ช่วยเจ้าพนักงานธุรการ"
              />
            </div>
          </div>
        </div>

        <div className="mi-sheet-foot">
          <button type="submit" className="mi-btn mi-btn-primary" disabled={busy}>
            <Save size={16} />
            บันทึกค่าหัวแบบฟอร์ม &amp; ผู้ลงนาม
          </button>
        </div>
      </form>
    </div>
  );
}
