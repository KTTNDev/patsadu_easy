'use client';
import {useMemo, useState} from 'react';
import {Edit3, Trash2, UserPlus, X} from 'lucide-react';
import type {StaffMember} from '@/lib/inventory/types';

interface Props {
  staffDirectory: StaffMember[];
  busy: boolean;
  onCreate: (input: {
    fullName: string;
    nickname: string;
    position: string;
    subUnit: string;
  }) => Promise<StaffMember | undefined>;
  onUpdate: (
    id: string,
    patch: {fullName: string; nickname: string; position: string; subUnit: string},
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}

export function StaffDirectorySheet({
  staffDirectory,
  busy,
  onCreate,
  onUpdate,
  onDelete,
  onClose,
}: Props) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [position, setPosition] = useState('เจ้าหน้าที่กองสวัสดิการสังคม');
  const [subUnit, setSubUnit] = useState('กองสวัสดิการสังคม');
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return staffDirectory;
    return staffDirectory.filter(s =>
      `${s.fullName} ${s.nickname} ${s.position} ${s.subUnit}`.toLowerCase().includes(q),
    );
  }, [staffDirectory, search]);

  function openNew() {
    setEditingId(null);
    setFullName('');
    setNickname('');
    setPosition('เจ้าหน้าที่กองสวัสดิการสังคม');
    setSubUnit('กองสวัสดิการสังคม');
    setShowForm(true);
    setError('');
  }

  function openEdit(s: StaffMember) {
    setEditingId(s.id);
    setFullName(s.fullName);
    setNickname(s.nickname);
    setPosition(s.position);
    setSubUnit(s.subUnit);
    setShowForm(true);
    setError('');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) {
      setError('กรุณาระบุชื่อ-สกุล');
      return;
    }
    try {
      if (editingId) {
        await onUpdate(editingId, {
          fullName: fullName.trim(),
          nickname: nickname.trim(),
          position: position.trim() || 'เจ้าหน้าที่กองสวัสดิการสังคม',
          subUnit: subUnit.trim() || 'กองสวัสดิการสังคม',
        });
      } else {
        await onCreate({
          fullName: fullName.trim(),
          nickname: nickname.trim(),
          position: position.trim() || 'เจ้าหน้าที่กองสวัสดิการสังคม',
          subUnit: subUnit.trim() || 'กองสวัสดิการสังคม',
        });
      }
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  }

  return (
    <div
      className="mi-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ฐานข้อมูลรายชื่อเจ้าหน้าที่"
    >
      <div className="mi-sheet" style={{maxHeight: '90dvh'}}>
        <div className="mi-sheet-head">
          <h2>ฐานข้อมูลรายชื่อเจ้าหน้าที่ ({staffDirectory.length})</h2>
          <button type="button" className="mi-icon-btn" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>
        </div>

        <div className="mi-sheet-body">
          {error && <div className="mi-toast mi-toast-err">{error}</div>}

          {showForm ? (
            <form
              onSubmit={handleSave}
              style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: 12,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <strong style={{fontSize: '0.9rem'}}>
                {editingId ? 'แก้ไขข้อมูลเจ้าหน้าที่' : 'เพิ่มเจ้าหน้าที่ใหม่'}
              </strong>
              <div className="mi-field">
                <label htmlFor="mi-staff-fullname">ชื่อ-สกุล *</label>
                <input
                  id="mi-staff-fullname"
                  required
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                />
              </div>
              <div className="mi-field">
                <label htmlFor="mi-staff-nick">ชื่อเล่น / ปุ่มลัด</label>
                <input
                  id="mi-staff-nick"
                  value={nickname}
                  onChange={e => setNickname(e.target.value)}
                />
              </div>
              <div className="mi-field">
                <label htmlFor="mi-staff-pos">ตำแหน่ง *</label>
                <input
                  id="mi-staff-pos"
                  required
                  value={position}
                  onChange={e => setPosition(e.target.value)}
                />
              </div>
              <div className="mi-field">
                <label htmlFor="mi-staff-unit">ฝ่าย / งาน</label>
                <input
                  id="mi-staff-unit"
                  value={subUnit}
                  onChange={e => setSubUnit(e.target.value)}
                />
              </div>
              <div style={{display: 'grid', gridTemplateColumns: '1fr auto', gap: 8}}>
                <button type="submit" className="mi-btn mi-btn-primary" disabled={busy}>
                  บันทึก
                </button>
                <button
                  type="button"
                  className="mi-btn"
                  style={{width: 'auto'}}
                  onClick={() => setShowForm(false)}
                >
                  ยกเลิก
                </button>
              </div>
            </form>
          ) : (
            <>
              <div style={{display: 'flex', gap: 8}}>
                <input
                  type="search"
                  placeholder="ค้นหารายชื่อ..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  style={{
                    flex: 1,
                    minHeight: 42,
                    padding: '8px 11px',
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                  }}
                />
                <button
                  type="button"
                  className="mi-btn mi-btn-primary"
                  style={{width: 'auto', minHeight: 42}}
                  onClick={openNew}
                >
                  <UserPlus size={16} />
                  เพิ่ม
                </button>
              </div>

              {filtered.map(s => (
                <div
                  key={s.id}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: 12,
                    padding: 10,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      background: '#dbeafe',
                      color: '#1d4ed8',
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {(s.nickname || s.fullName).slice(0, 2)}
                  </div>
                  <div style={{flex: 1, minWidth: 0}}>
                    <div style={{fontWeight: 800, fontSize: '0.88rem'}}>
                      {s.fullName}{' '}
                      {s.nickname && (
                        <span style={{fontWeight: 600, color: '#2563eb'}}>({s.nickname})</span>
                      )}
                    </div>
                    <div style={{fontSize: '0.76rem', color: '#475569'}}>
                      {s.position} · {s.subUnit} · เบิกแล้ว {s.usageCount} ครั้ง
                    </div>
                  </div>
                  <div style={{display: 'flex', gap: 4}}>
                    <button
                      type="button"
                      className="mi-icon-btn"
                      aria-label={`แก้ไข ${s.fullName}`}
                      onClick={() => openEdit(s)}
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      className="mi-icon-btn"
                      style={{borderColor: '#fca5a5', color: '#b91c1c'}}
                      aria-label={`ลบ ${s.fullName}`}
                      disabled={busy}
                      onClick={() => void onDelete(s.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
