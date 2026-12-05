'use client';
import {useMemo, useState} from 'react';
import {UserPlus, Users} from 'lucide-react';
import type {StaffMember} from '@/lib/inventory/types';

interface Props {
  label: string;
  inputId: string;
  staffDirectory: StaffMember[];
  selectedName: string;
  selectedId?: string;
  onSelect: (staff: {id?: string; fullName: string; position: string}) => void;
  onCreateStaff: (input: {
    fullName: string;
    nickname: string;
    position: string;
    subUnit: string;
  }) => Promise<StaffMember | undefined>;
  onOpenDirectory?: () => void;
  busy?: boolean;
}

function getThaiInitials(fullName: string, nickname?: string): string {
  const cleaned = (nickname || fullName)
    .replace(/^(นาย|นางสาว|นาง|ว่าที่\s*ร\.ต\.|จ\.ส\.อ\.|ส\.อ\.)\s*/u, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const chars = (s: string) => Array.from(s).filter(c => /[\u0E01-\u0E2E A-Za-z0-9]/.test(c));
  if (parts.length >= 2) {
    const a = chars(parts[0]!)[0] ?? parts[0]![0] ?? '';
    const b = chars(parts[1]!)[0] ?? parts[1]![0] ?? '';
    return `${a}${b}` || cleaned.slice(0, 2);
  }
  const c = chars(cleaned);
  return (c.slice(0, 2).join('') || cleaned.slice(0, 2)).toUpperCase();
}

export function StaffQuickPicker({
  label,
  inputId,
  staffDirectory,
  selectedName,
  selectedId,
  onSelect,
  onCreateStaff,
  onOpenDirectory,
  busy,
}: Props) {
  const [adding, setAdding] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newNickname, setNewNickname] = useState('');
  const [newPosition, setNewPosition] = useState('เจ้าหน้าที่กองสวัสดิการสังคม');
  const [newSubUnit, setNewSubUnit] = useState('กองสวัสดิการสังคม');
  const [localError, setLocalError] = useState('');
  const [saving, setSaving] = useState(false);

  const topFrequent = useMemo(() => staffDirectory.slice(0, 6), [staffDirectory]);
  const selectedStaff = useMemo(
    () =>
      (selectedId ? staffDirectory.find(s => s.id === selectedId) : undefined) ??
      staffDirectory.find(s => s.fullName === selectedName),
    [staffDirectory, selectedId, selectedName],
  );

  async function handleAddInline() {
    setLocalError('');
    if (!newFullName.trim()) {
      setLocalError('กรุณาระบุชื่อ-สกุลเจ้าหน้าที่');
      return;
    }
    setSaving(true);
    try {
      const created = await onCreateStaff({
        fullName: newFullName.trim(),
        nickname: newNickname.trim(),
        position: newPosition.trim() || 'เจ้าหน้าที่กองสวัสดิการสังคม',
        subUnit: newSubUnit.trim() || 'กองสวัสดิการสังคม',
      });
      if (created) {
        onSelect({id: created.id, fullName: created.fullName, position: created.position});
      }
      setAdding(false);
      setNewFullName('');
      setNewNickname('');
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'เพิ่มรายชื่อเจ้าหน้าที่ไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6}}>
        <label htmlFor={inputId} style={{fontSize: '0.82rem', fontWeight: 700, color: '#334155'}}>
          {label}
        </label>
        {onOpenDirectory && (
          <button
            type="button"
            className="mi-chip"
            style={{minHeight: 30, fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: 4}}
            onClick={onOpenDirectory}
          >
            <Users size={13} />
            จัดการรายชื่อ (DB)
          </button>
        )}
      </div>

      {topFrequent.length > 0 && (
        <div className="mi-chip-row" aria-label={`ผู้เบิกบ่อย (${label})`}>
          {topFrequent.map(st => {
            const isSelected = selectedId ? selectedId === st.id : selectedName === st.fullName;
            return (
              <button
                key={st.id}
                type="button"
                className={`mi-chip ${isSelected ? 'is-selected' : ''}`}
                onClick={() =>
                  onSelect({id: st.id, fullName: st.fullName, position: st.position})
                }
              >
                <span className="mi-avatar" aria-hidden="true">
                  {getThaiInitials(st.fullName, st.nickname)}
                </span>
                <span>{st.nickname || st.fullName}</span>
              </button>
            );
          })}
        </div>
      )}

      {staffDirectory.length > 0 && (
        <select
          aria-label={`เลือกจากฐานข้อมูล (${label})`}
          value={selectedStaff?.id ?? ''}
          onChange={e => {
            const picked = staffDirectory.find(s => s.id === e.target.value);
            if (picked) {
              onSelect({id: picked.id, fullName: picked.fullName, position: picked.position});
            }
          }}
          style={{
            width: '100%',
            minHeight: 42,
            padding: '8px 10px',
            borderRadius: 10,
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            fontSize: '0.88rem',
            color: '#0f172a',
          }}
        >
          <option value="">
            -- เลือกจากรายชื่อในฐานข้อมูล ({staffDirectory.length} คน) --
          </option>
          {staffDirectory.map(s => (
            <option key={s.id} value={s.id}>
              {s.fullName}
              {s.nickname ? ` (${s.nickname})` : ''} — {s.position}
            </option>
          ))}
        </select>
      )}

      <input
        id={inputId}
        list={`${inputId}-datalist`}
        value={selectedName}
        placeholder="หรือพิมพ์ชื่อ-สกุลเจ้าหน้าที่..."
        onChange={e => {
          const val = e.target.value;
          const match = staffDirectory.find(s => s.fullName === val);
          onSelect({
            id: match?.id,
            fullName: val,
            position: match?.position || 'เจ้าหน้าที่กองสวัสดิการสังคม',
          });
        }}
        style={{
          width: '100%',
          minHeight: 44,
          padding: '9px 11px',
          borderRadius: 10,
          border: '1px solid #cbd5e1',
          fontSize: '0.9rem',
        }}
      />
      {selectedStaff && (
        <div style={{fontSize: '0.75rem', color: '#475569'}}>
          ตำแหน่ง: {selectedStaff.position} · {selectedStaff.subUnit}
        </div>
      )}
      <datalist id={`${inputId}-datalist`}>
        {staffDirectory.map(s => (
          <option key={s.id} value={s.fullName}>
            {s.position} ({s.subUnit})
          </option>
        ))}
      </datalist>

      {!adding ? (
        <button
          type="button"
          className="mi-chip"
          style={{
            alignSelf: 'flex-start',
            borderStyle: 'dashed',
            borderColor: '#2563eb',
            color: '#1d4ed8',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
          }}
          onClick={() => setAdding(true)}
        >
          <UserPlus size={14} />
          + เพิ่มชื่อเจ้าหน้าที่ใหม่ลงฐานข้อมูล
        </button>
      ) : (
        <div
          style={{
            background: '#eff6ff',
            border: '1px solid #93c5fd',
            borderRadius: 12,
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{fontSize: '0.8rem', fontWeight: 700, color: '#1e3a8a'}}>
            เพิ่มเจ้าหน้าที่ใหม่ลงฐานข้อมูล
          </div>
          {localError && <div className="mi-toast mi-toast-err">{localError}</div>}
          <input
            aria-label="ชื่อ-สกุลเจ้าหน้าที่ใหม่"
            placeholder="ชื่อ-สกุล เช่น นายธนพล ใจดี"
            value={newFullName}
            onChange={e => setNewFullName(e.target.value)}
            style={{minHeight: 40, padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1'}}
          />
          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6}}>
            <input
              aria-label="ชื่อเล่น/ปุ่มลัด"
              placeholder="ชื่อเล่น/ปุ่มลัด"
              value={newNickname}
              onChange={e => setNewNickname(e.target.value)}
              style={{minHeight: 40, padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1'}}
            />
            <input
              aria-label="ตำแหน่งเจ้าหน้าที่ใหม่"
              placeholder="ตำแหน่ง"
              value={newPosition}
              onChange={e => setNewPosition(e.target.value)}
              style={{minHeight: 40, padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1'}}
            />
          </div>
          <input
            aria-label="ฝ่าย/งาน"
            placeholder="ฝ่าย/งาน เช่น กองสวัสดิการสังคม"
            value={newSubUnit}
            onChange={e => setNewSubUnit(e.target.value)}
            style={{minHeight: 40, padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1'}}
          />
          <div style={{display: 'grid', gridTemplateColumns: '1fr auto', gap: 6}}>
            <button
              type="button"
              className="mi-btn mi-btn-primary"
              style={{minHeight: 40}}
              disabled={busy || saving}
              onClick={() => void handleAddInline()}
            >
              {saving ? 'กำลังบันทึก…' : 'บันทึกและเลือกชื่อนี้'}
            </button>
            <button
              type="button"
              className="mi-btn"
              style={{minHeight: 40, width: 'auto'}}
              onClick={() => setAdding(false)}
            >
              ยกเลิก
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
