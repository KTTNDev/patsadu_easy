'use client';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {appConfirm} from '@/components/ui/AppDialogProvider';
import {
  History,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type {InventorySessionUser, InventoryUserRole} from '@/lib/auth/inventory-auth';

interface AuthorizedUserItem {
  email: string;
  fullName: string;
  position: string;
  role: InventoryUserRole;
  isActive: boolean;
  addedAt: string;
  addedBy: string;
}

interface AuditLogItem {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorName: string;
  actorPosition: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}

interface AuthMeResponse {
  authenticated: boolean;
  user: InventorySessionUser | null;
  googleConfigured: boolean;
  googleEnabled: boolean;
  pinEnabled: boolean;
  authRequired: boolean;
}

interface Props {
  onClose: () => void;
  onAfterClearCache: () => Promise<void>;
}

const ACTION_BADGE: Record<string, {label: string; bg: string; fg: string}> = {
  LOGIN: {label: 'เข้าสู่ระบบ', bg: '#ecfdf5', fg: '#065f46'},
  LOGOUT: {label: 'ออกจากระบบ', bg: '#f4f4f5', fg: '#3f3f46'},
  LOGIN_DENIED: {label: 'ถูกปฏิเสธ', bg: '#fef2f2', fg: '#991b1b'},
  CREATE: {label: 'เพิ่มข้อมูล', bg: '#ecfdf5', fg: '#065f46'},
  INTAKE: {label: 'รับเข้าคลัง', bg: '#ecfdf5', fg: '#065f46'},
  UPDATE: {label: 'แก้ไขข้อมูล', bg: '#eff6ff', fg: '#1d4ed8'},
  MOVE_LOCATION: {label: 'ย้ายสถานที่', bg: '#eff6ff', fg: '#1d4ed8'},
  COMMIT: {label: 'เบิก/ตัดสต๊อก', bg: '#fef3c7', fg: '#92400e'},
  DELETE: {label: 'ลบข้อมูล', bg: '#fef2f2', fg: '#991b1b'},
  ARCHIVE: {label: 'เก็บถาวร', bg: '#fef2f2', fg: '#991b1b'},
  CANCEL: {label: 'ยกเลิก', bg: '#fef2f2', fg: '#991b1b'},
  ROLLOVER: {label: 'ปิดงบยกยอด', bg: '#f3e8ff', fg: '#6b21a8'},
};

function formatAuditTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('th-TH-u-nu-latn', {
    timeZone: 'Asia/Bangkok',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function clearAllMobileCaches(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem('sarabun:mobile-inventory:v1');
    window.sessionStorage.clear();
  } catch {
    // ignore storage access issues
  }
  if ('caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map(k => window.caches.delete(k)));
    } catch {
      // ignore cache API errors
    }
  }
}

export function SecurityAuditSheet({onClose, onAfterClearCache}: Props) {
  const [subTab, setSubTab] = useState<'account' | 'users' | 'audit'>('account');
  const [me, setMe] = useState<AuthMeResponse | null>(null);
  const [users, setUsers] = useState<AuthorizedUserItem[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{text: string; error?: boolean} | null>(null);

  // Add/Edit authorized user form
  const [showAddForm, setShowAddForm] = useState(false);
  const [formEmail, setFormEmail] = useState('');
  const [formName, setFormName] = useState('');
  const [formPosition, setFormPosition] = useState('');
  const [formRole, setFormRole] = useState<InventoryUserRole>('STAFF');

  // Audit filter
  const [auditSearch, setAuditSearch] = useState('');
  const [auditFilter, setAuditFilter] = useState<'ALL' | 'CREATE' | 'UPDATE' | 'DELETE' | 'AUTH'>('ALL');

  const loadAccount = useCallback(async () => {
    try {
      const res = await fetch('/api/inventory/auth/me', {cache: 'no-store'});
      if (res.ok) setMe((await res.json()) as AuthMeResponse);
    } catch {
      // ignore
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/inventory/security/users', {cache: 'no-store'});
      const data = (await res.json().catch(() => ({}))) as {users?: AuthorizedUserItem[]; error?: string};
      if (!res.ok) throw new Error(data.error || 'โหลดรายชื่อผู้มีสิทธิ์ไม่สำเร็จ');
      setUsers(data.users ?? []);
    } catch (e) {
      setMessage({text: e instanceof Error ? e.message : 'โหลดข้อมูลไม่สำเร็จ', error: true});
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/inventory/security/audit?limit=150', {cache: 'no-store'});
      const data = (await res.json().catch(() => ({}))) as {logs?: AuditLogItem[]; error?: string};
      if (!res.ok) throw new Error(data.error || 'โหลดประวัติการใช้งานไม่สำเร็จ');
      setLogs(data.logs ?? []);
    } catch (e) {
      setMessage({text: e instanceof Error ? e.message : 'โหลดประวัติไม่สำเร็จ', error: true});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  useEffect(() => {
    if (subTab === 'users') void loadUsers();
    if (subTab === 'audit') void loadAudit();
  }, [subTab, loadUsers, loadAudit]);

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return logs.filter(item => {
      if (auditFilter === 'CREATE' && !['CREATE', 'INTAKE', 'COMMIT'].includes(item.action)) return false;
      if (auditFilter === 'UPDATE' && !['UPDATE', 'MOVE_LOCATION', 'ROLLOVER'].includes(item.action)) return false;
      if (auditFilter === 'DELETE' && !['DELETE', 'ARCHIVE', 'CANCEL'].includes(item.action)) return false;
      if (auditFilter === 'AUTH' && !['LOGIN', 'LOGOUT', 'LOGIN_DENIED'].includes(item.action)) return false;
      if (!q) return true;
      return [item.actorName, item.actorEmail, item.actorPosition, item.summary, item.action]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [logs, auditSearch, auditFilter]);

  async function handleClearCacheOnly() {
    setBusy(true);
    setMessage(null);
    try {
      await clearAllMobileCaches();
      await onAfterClearCache();
      setMessage({text: 'ล้างแคชบนเครื่องและดึงข้อมูลล่าสุดจาก Google Sheets เรียบร้อยแล้ว'});
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    try {
      await fetch('/api/inventory/auth/logout', {method: 'POST'});
      await clearAllMobileCaches();
      window.location.href = '/m/inventory/login';
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    if (!formEmail.trim() || !formName.trim()) {
      setMessage({text: 'กรุณากรอกอีเมล Google และชื่อ-สกุล', error: true});
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/inventory/security/users', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          email: formEmail.trim().toLowerCase(),
          fullName: formName.trim(),
          position: formPosition.trim(),
          role: formRole,
          isActive: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {users?: AuthorizedUserItem[]; error?: string};
      if (!res.ok) throw new Error(data.error || 'บันทึกสิทธิ์ไม่สำเร็จ');
      setUsers(data.users ?? []);
      setFormEmail('');
      setFormName('');
      setFormPosition('');
      setFormRole('STAFF');
      setShowAddForm(false);
      setMessage({text: 'บันทึกสิทธิ์ผู้ใช้งานลง Google Sheets (AuthorizedUsers) แล้ว'});
    } catch (err) {
      setMessage({text: err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', error: true});
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(user: AuthorizedUserItem) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/inventory/security/users', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          email: user.email,
          fullName: user.fullName,
          position: user.position,
          role: user.role,
          isActive: !user.isActive,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {users?: AuthorizedUserItem[]; error?: string};
      if (!res.ok) throw new Error(data.error || 'อัปเดตสถานะไม่สำเร็จ');
      setUsers(data.users ?? []);
      setMessage({text: `${user.isActive ? 'ระงับสิทธิ์' : 'เปิดใช้งานสิทธิ์'} ${user.email} แล้ว`});
    } catch (err) {
      setMessage({text: err instanceof Error ? err.message : 'อัปเดตไม่สำเร็จ', error: true});
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteUser(email: string) {
    const ok = await appConfirm({
      title: 'ยืนยันการลบสิทธิ์ผู้ใช้งาน',
      itemName: email,
      description: 'ผู้ใช้งานอีเมลนี้จะถูกถอดออกจากรายชื่อผู้มีสิทธิ์เข้าใช้งานระบบคลังพัสดุและสารบรรณ',
      warnings: [
        'บัญชีนี้จะไม่สามารถเข้าสู่ระบบด้วยอีเมลดังกล่าวได้ทันทีหลังยืนยัน',
        'ประวัติการเบิกพัสดุและบันทึกการทำงานเดิมจะยังคงถูกเก็บไว้ในระบบ',
      ],
      variant: 'danger',
      confirmLabel: 'ลบสิทธิ์ผู้ใช้งาน',
      cancelLabel: 'ยกเลิก',
    });
    if (!ok) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/inventory/security/users', {
        method: 'DELETE',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email}),
      });
      const data = (await res.json().catch(() => ({}))) as {users?: AuthorizedUserItem[]; error?: string};
      if (!res.ok) throw new Error(data.error || 'ลบสิทธิ์ไม่สำเร็จ');
      setUsers(data.users ?? []);
      setMessage({text: `ลบสิทธิ์ ${email} เรียบร้อยแล้ว`});
    } catch (err) {
      setMessage({text: err instanceof Error ? err.message : 'ลบสิทธิ์ไม่สำเร็จ', error: true});
    } finally {
      setBusy(false);
    }
  }

  const isAdmin = !me?.user || me.user.role === 'ADMIN';

  return (
    <div
      className="mi-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ความปลอดภัย สิทธิ์ผู้ใช้งาน และประวัติการแก้ไข"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mi-sheet" style={{maxHeight: '92dvh'}}>
        <div className="mi-sheet-handle" aria-hidden="true" />
        <div className="mi-sheet-head">
          <h2 style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
            <ShieldCheck size={18} /> ความปลอดภัย &amp; ประวัติระบบ
          </h2>
          <button type="button" className="mi-icon-btn" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>
        </div>

        <div className="mi-sheet-body" style={{gap: 12}}>
          <div style={{display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6}}>
            <button
              type="button"
              className={`mi-cat-pill ${subTab === 'account' ? 'is-active' : ''}`}
              onClick={() => setSubTab('account')}
              style={{justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: 4}}
            >
              <UserCheck size={14} /> บัญชี/แคช
            </button>
            <button
              type="button"
              className={`mi-cat-pill ${subTab === 'users' ? 'is-active' : ''}`}
              onClick={() => setSubTab('users')}
              style={{justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: 4}}
            >
              <UserPlus size={14} /> สิทธิ์ใช้งาน
            </button>
            <button
              type="button"
              className={`mi-cat-pill ${subTab === 'audit' ? 'is-active' : ''}`}
              onClick={() => setSubTab('audit')}
              style={{justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: 4}}
            >
              <History size={14} /> ประวัติ
            </button>
          </div>

          {message && (
            <div className={`mi-toast ${message.error ? 'mi-toast-err' : 'mi-toast-ok'}`}>
              <span>{message.text}</span>
            </div>
          )}

          {subTab === 'account' && (
            <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
              <div
                style={{
                  border: '1px solid rgba(228,228,231,0.95)',
                  borderRadius: 14,
                  padding: 14,
                  background: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                {me?.user?.picture ? (
                  <img
                    src={me.user.picture}
                    alt={me.user.fullName}
                    width={44}
                    height={44}
                    style={{width: 44, height: 44, borderRadius: '9999px', objectFit: 'cover'}}
                  />
                ) : (
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '9999px',
                      background: '#ecfdf5',
                      color: '#047857',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    <ShieldCheck size={20} />
                  </div>
                )}
                <div style={{minWidth: 0, flex: 1}}>
                  <div style={{fontWeight: 700, fontSize: '0.92rem', color: '#18181b'}}>
                    {me?.user ? me.user.fullName : 'โหมดใช้งานภายใน (ยังไม่ได้ล็อกอิน Google)'}
                  </div>
                  {me?.user?.position && (
                    <div style={{fontSize: '0.78rem', color: '#52525b'}}>{me.user.position}</div>
                  )}
                  <div style={{fontSize: '0.74rem', color: '#71717a', marginTop: 2}}>
                    {me?.user ? `${me.user.email} · สิทธิ์ ${me.user.role}` : 'สามารถเข้าสู่ระบบด้วยบัญชี Google เพื่อระบุตัวตนใน Audit Log'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="mi-btn"
                disabled={busy}
                onClick={() => void handleClearCacheOnly()}
                style={{
                  width: '100%',
                  border: '1px solid rgba(228,228,231,0.95)',
                  background: '#fff',
                  color: '#18181b',
                }}
              >
                <RefreshCw size={16} /> ล้างแคชบนอุปกรณ์ &amp; โหลดข้อมูลใหม่
              </button>

              {me?.googleConfigured && (!me.authenticated || me.user?.authMethod !== 'google') && (
                <a
                  href="/api/inventory/auth/google"
                  className="mi-btn mi-btn-primary"
                  style={{width: '100%', textDecoration: 'none'}}
                >
                  <LogIn size={16} /> เข้าสู่ระบบด้วย Google
                </a>
              )}

              <button
                type="button"
                className="mi-btn"
                disabled={busy}
                onClick={() => void handleLogout()}
                style={{
                  width: '100%',
                  background: '#fef2f2',
                  border: '1px solid rgba(239,68,68,0.35)',
                  color: '#991b1b',
                }}
              >
                <LogOut size={16} /> ออกจากระบบ &amp; ล้างแคชทั้งหมด
              </button>
            </div>
          )}

          {subTab === 'users' && (
            <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8}}>
                <span style={{fontSize: '0.8rem', fontWeight: 700, color: '#3f3f46'}}>
                  รายชื่อผู้มีสิทธิ์ ({users.length} บัญชี · ชีต AuthorizedUsers)
                </span>
                <div style={{display: 'inline-flex', gap: 6}}>
                  <button type="button" className="mi-icon-btn" onClick={() => void loadUsers()} aria-label="รีเฟรชรายชื่อ">
                    <RefreshCw size={14} />
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      className="mi-icon-btn"
                      style={{background: '#18181b', color: '#fff', borderColor: '#18181b'}}
                      onClick={() => setShowAddForm(v => !v)}
                    >
                      <Plus size={14} /> เพิ่มอีเมล
                    </button>
                  )}
                </div>
              </div>

              {showAddForm && isAdmin && (
                <form
                  onSubmit={e => void handleSaveUser(e)}
                  style={{
                    border: '1px solid rgba(228,228,231,0.95)',
                    borderRadius: 12,
                    padding: 12,
                    background: '#fff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div className="mi-field">
                    <label htmlFor="sec-email">อีเมล Google *</label>
                    <input
                      id="sec-email"
                      type="email"
                      required
                      placeholder="name@gmail.com"
                      value={formEmail}
                      onChange={e => setFormEmail(e.target.value)}
                    />
                  </div>
                  <div className="mi-field">
                    <label htmlFor="sec-name">ชื่อ-นามสกุล *</label>
                    <input
                      id="sec-name"
                      required
                      placeholder="นาย/นางสาว..."
                      value={formName}
                      onChange={e => setFormName(e.target.value)}
                    />
                  </div>
                  <div className="mi-field">
                    <label htmlFor="sec-pos">ตำแหน่ง</label>
                    <input
                      id="sec-pos"
                      placeholder="เจ้าพนักงานธุรการปฏิบัติงาน"
                      value={formPosition}
                      onChange={e => setFormPosition(e.target.value)}
                    />
                  </div>
                  <div className="mi-field">
                    <label htmlFor="sec-role">ระดับสิทธิ์</label>
                    <select
                      id="sec-role"
                      value={formRole}
                      onChange={e => setFormRole(e.target.value as InventoryUserRole)}
                    >
                      <option value="STAFF">STAFF (ใช้งานคลังพัสดุ + ดูประวัติ)</option>
                      <option value="ADMIN">ADMIN (จัดการสิทธิ์ผู้ใช้งานได้)</option>
                    </select>
                  </div>
                  <div style={{display: 'flex', gap: 8, justifyContent: 'flex-end'}}>
                    <button type="button" className="mi-icon-btn" onClick={() => setShowAddForm(false)}>
                      ยกเลิก
                    </button>
                    <button
                      type="submit"
                      className="mi-btn mi-btn-primary"
                      disabled={busy}
                      style={{minHeight: 38, padding: '0 14px'}}
                    >
                      บันทึกสิทธิ์
                    </button>
                  </div>
                </form>
              )}

              {loading ? (
                <div className="mi-empty">กำลังโหลดรายชื่อผู้มีสิทธิ์…</div>
              ) : users.length === 0 ? (
                <div className="mi-empty">
                  ยังไม่มีรายชื่อในชีต AuthorizedUsers
                  <span style={{fontSize: '0.76rem', fontWeight: 500}}>
                    เพิ่มอีเมลจากปุ่ม “เพิ่มอีเมล” หรือกรอกใน Google Sheets แท็บ AuthorizedUsers ได้เลย
                  </span>
                </div>
              ) : (
                <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
                  {users.map(u => (
                    <div
                      key={u.email}
                      style={{
                        border: '1px solid rgba(228,228,231,0.95)',
                        borderRadius: 12,
                        padding: 10,
                        background: u.isActive ? '#fff' : '#f4f4f5',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div style={{minWidth: 0, flex: 1}}>
                        <div style={{fontWeight: 700, fontSize: '0.86rem', color: '#18181b'}}>
                          {u.fullName}{' '}
                          <span
                            style={{
                              fontSize: '0.68rem',
                              padding: '1px 6px',
                              borderRadius: 999,
                              background: u.role === 'ADMIN' ? '#18181b' : '#f4f4f5',
                              color: u.role === 'ADMIN' ? '#fff' : '#3f3f46',
                            }}
                          >
                            {u.role}
                          </span>
                        </div>
                        <div style={{fontSize: '0.75rem', color: '#52525b'}}>
                          {u.position || 'ไม่ระบุตำแหน่ง'}
                        </div>
                        <div style={{fontSize: '0.72rem', color: '#71717a'}}>{u.email}</div>
                      </div>
                      {isAdmin && (
                        <div style={{display: 'inline-flex', gap: 5, flexShrink: 0}}>
                          <button
                            type="button"
                            className="mi-icon-btn"
                            disabled={busy}
                            onClick={() => void handleToggleActive(u)}
                            style={{fontSize: '0.72rem'}}
                          >
                            {u.isActive ? 'เปิดใช้' : 'ระงับอยู่'}
                          </button>
                          <button
                            type="button"
                            className="mi-icon-btn"
                            disabled={busy}
                            aria-label={`ลบสิทธิ์ ${u.email}`}
                            onClick={() => void handleDeleteUser(u.email)}
                            style={{color: '#991b1b'}}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {subTab === 'audit' && (
            <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
              <div style={{display: 'flex', gap: 6, alignItems: 'center'}}>
                <div style={{position: 'relative', flex: 1}}>
                  <Search size={14} className="mi-search-icon" />
                  <input
                    type="search"
                    className="mi-search-input"
                    style={{height: 36, fontSize: '0.82rem'}}
                    placeholder="ค้นหาชื่อผู้ทำรายการ อีเมล หรือรายละเอียด..."
                    value={auditSearch}
                    onChange={e => setAuditSearch(e.target.value)}
                  />
                </div>
                <button type="button" className="mi-icon-btn" onClick={() => void loadAudit()} aria-label="รีเฟรชประวัติ">
                  <RefreshCw size={14} />
                </button>
              </div>

              <div className="mi-cat-strip" style={{padding: 0}}>
                {(
                  [
                    ['ALL', 'ทั้งหมด'],
                    ['CREATE', 'เพิ่ม/เบิก/รับเข้า'],
                    ['UPDATE', 'แก้ไข'],
                    ['DELETE', 'ลบ/ยกเลิก'],
                    ['AUTH', 'เข้า-ออกระบบ'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    className={`mi-cat-pill ${auditFilter === k ? 'is-active' : ''}`}
                    onClick={() => setAuditFilter(k)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {loading ? (
                <div className="mi-empty">กำลังโหลดประวัติจาก Google Sheets…</div>
              ) : filteredLogs.length === 0 ? (
                <div className="mi-empty">ยังไม่มีประวัติการทำรายการ</div>
              ) : (
                <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
                  {filteredLogs.map(log => {
                    const badge = ACTION_BADGE[log.action] ?? {
                      label: log.action,
                      bg: '#f4f4f5',
                      fg: '#3f3f46',
                    };
                    return (
                      <div
                        key={log.id}
                        style={{
                          border: '1px solid rgba(228,228,231,0.95)',
                          borderRadius: 12,
                          padding: '9px 11px',
                          background: '#fff',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6}}>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: badge.bg,
                              color: badge.fg,
                            }}
                          >
                            {badge.label}
                          </span>
                          <span className="mi-num" style={{fontSize: '0.7rem', color: '#71717a'}}>
                            {formatAuditTime(log.timestamp)}
                          </span>
                        </div>
                        <div style={{fontSize: '0.82rem', fontWeight: 600, color: '#18181b'}}>
                          {log.summary}
                        </div>
                        <div style={{fontSize: '0.72rem', color: '#52525b'}}>
                          โดย {log.actorName}
                          {log.actorPosition ? ` (${log.actorPosition})` : ''} · {log.actorEmail}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
