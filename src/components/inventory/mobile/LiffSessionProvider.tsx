'use client';
import {useEffect, useState} from 'react';
import {useRouter, useSearchParams} from 'next/navigation';
import {CheckCircle2, KeyRound, Link2, LoaderCircle, UserCheck} from 'lucide-react';
import './mobile-inventory.css';

interface StaffOption {
  id: string;
  fullName: string;
  position: string;
  subUnit: string;
}

interface AuthorizedOption {
  email: string;
  fullName: string;
  position: string;
  role: 'ADMIN' | 'STAFF';
}

interface LineProfile {
  lineUserId: string;
  displayName: string;
  pictureUrl: string;
}

type LiffState =
  | {phase: 'INIT'}
  | {phase: 'AUTHENTICATED'; message: string}
  | {
      phase: 'NEEDS_BINDING';
      idToken: string;
      profile: LineProfile;
      staffOptions: StaffOption[];
      authorizedOptions: AuthorizedOption[];
    }
  | {phase: 'ERROR'; message: string};

export function LiffSessionProvider() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [state, setState] = useState<LiffState>({phase: 'INIT'});
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [selectedEmail, setSelectedEmail] = useState('');
  const [pin, setPin] = useState('');
  const [notifyRequisition, setNotifyRequisition] = useState(true);
  const [notifyLowStock, setNotifyLowStock] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const buildTargetUrl = () => {
    const params = new URLSearchParams();
    const tab = searchParams.get('tab');
    const itemId = searchParams.get('itemId');
    const docId = searchParams.get('docId');
    if (tab) params.set('tab', tab);
    if (itemId) params.set('itemId', itemId);
    if (docId) params.set('docId', docId);
    const qs = params.toString();
    return `/m/inventory${qs ? `?${qs}` : ''}`;
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const mockToken = searchParams.get('mockIdToken');
        let idToken = mockToken || '';

        if (!idToken) {
          const liffId = (process.env.NEXT_PUBLIC_LIFF_ID ?? '').trim();
          if (!liffId) {
            if (active) {
              router.replace(buildTargetUrl());
            }
            return;
          }
          const liffMod = await import('@line/liff');
          const liff = liffMod.default;
          await liff.init({liffId});
          if (!liff.isLoggedIn()) {
            liff.login({redirectUri: window.location.href});
            return;
          }
          idToken = liff.getIDToken() ?? '';
          if (!idToken) {
            throw new Error('ไม่สามารถอ่าน LINE ID Token ได้ กรุณาเปิดผ่านแอป LINE อีกครั้ง');
          }
        }

        const res = await fetch('/api/inventory/auth/line', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({action: 'EXCHANGE_TOKEN', idToken}),
        });
        const data = (await res.json().catch(() => ({}))) as {
          status?: 'AUTHENTICATED' | 'NEEDS_BINDING';
          profile?: LineProfile;
          staffOptions?: StaffOption[];
          authorizedOptions?: AuthorizedOption[];
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || 'ยืนยันตัวตนผ่าน LINE ไม่สำเร็จ');
        }
        if (!active) return;

        if (data.status === 'AUTHENTICATED') {
          setState({phase: 'AUTHENTICATED', message: 'เข้าสู่ระบบด้วย LINE เรียบร้อยแล้ว'});
          router.replace(buildTargetUrl());
          return;
        }

        if (data.status === 'NEEDS_BINDING' && data.profile) {
          const firstStaff = data.staffOptions?.[0]?.id ?? '';
          setSelectedStaffId(firstStaff);
          setState({
            phase: 'NEEDS_BINDING',
            idToken,
            profile: data.profile,
            staffOptions: data.staffOptions ?? [],
            authorizedOptions: data.authorizedOptions ?? [],
          });
        }
      } catch (err) {
        if (!active) return;
        setState({
          phase: 'ERROR',
          message: err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ LINE LIFF ได้',
        });
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleBindSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (state.phase !== 'NEEDS_BINDING') return;
    if (!selectedStaffId && !selectedEmail) {
      setFormError('กรุณาเลือกชื่อเจ้าหน้าที่ของคุณ');
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      const res = await fetch('/api/inventory/auth/line', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          action: 'BIND_ACCOUNT',
          idToken: state.idToken,
          staffId: selectedStaffId,
          email: selectedEmail,
          pin: pin.trim() || undefined,
          notifyRequisition,
          notifyLowStock,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {status?: string; error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'ผูกบัญชีไม่สำเร็จ');
      }
      setState({phase: 'AUTHENTICATED', message: 'ผูกบัญชีเรียบร้อย กำลังเข้าสู่ระบบพัสดุ…'});
      router.replace(buildTargetUrl());
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ผูกบัญชีไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="mi-shell"
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '20px 16px calc(24px + env(safe-area-inset-bottom))',
        background: '#F4F6F9',
      }}
    >
      <div
        style={{
          maxWidth: 420,
          width: '100%',
          margin: '0 auto',
          background: '#FFFFFF',
          borderRadius: 16,
          border: '1px solid rgba(228,228,231,0.8)',
          padding: 20,
          boxShadow: '0 8px 24px rgba(15,23,42,0.06)',
        }}
      >
        {state.phase === 'INIT' && (
          <div style={{textAlign: 'center', padding: '24px 8px'}}>
            <LoaderCircle size={28} className="spin" style={{color: '#05386B', margin: '0 auto 10px'}} />
            <div style={{fontSize: '0.95rem', fontWeight: 700, color: '#18181B'}}>
              กำลังเชื่อมต่อ LINE LIFF…
            </div>
          </div>
        )}

        {state.phase === 'AUTHENTICATED' && (
          <div style={{textAlign: 'center', padding: '24px 8px'}}>
            <CheckCircle2 size={28} style={{color: '#059669', margin: '0 auto 10px'}} />
            <div style={{fontSize: '0.95rem', fontWeight: 700, color: '#18181B'}}>{state.message}</div>
          </div>
        )}

        {state.phase === 'ERROR' && (
          <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
            <div style={{fontSize: '0.95rem', fontWeight: 700, color: '#BE123C'}}>
              เชื่อมต่อ LINE ไม่สำเร็จ
            </div>
            <div style={{fontSize: '0.84rem', color: '#52525B'}}>{state.message}</div>
            <button
              type="button"
              className="mi-btn mi-btn-primary"
              onClick={() => router.replace(buildTargetUrl())}
            >
              เข้าใช้งานระบบพัสดุต่อ
            </button>
          </div>
        )}

        {state.phase === 'NEEDS_BINDING' && (
          <form onSubmit={handleBindSubmit} style={{display: 'flex', flexDirection: 'column', gap: 12}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 999,
                  background: '#EFF6FF',
                  color: '#05386B',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <Link2 size={20} />
              </div>
              <div>
                <h1 style={{margin: 0, fontSize: '1rem', fontWeight: 700, color: '#18181B'}}>
                  ผูกบัญชีเจ้าหน้าที่
                </h1>
                <div style={{fontSize: '0.78rem', color: '#71717A'}}>
                  บัญชี LINE: {state.profile.displayName}
                </div>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: '#FFF1F2',
                  color: '#BE123C',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                }}
              >
                {formError}
              </div>
            )}

            <label style={{display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', fontWeight: 600}}>
              <span style={{display: 'inline-flex', alignItems: 'center', gap: 5}}>
                <UserCheck size={14} /> เลือกชื่อของคุณ
              </span>
              <select
                aria-label="เลือกชื่อของคุณ"
                value={selectedStaffId}
                onChange={e => setSelectedStaffId(e.target.value)}
                style={{
                  padding: '9px 10px',
                  borderRadius: 9,
                  border: '1px solid #CBD5E1',
                  fontSize: '0.88rem',
                  background: '#FFFFFF',
                }}
              >
                <option value="">-- เลือกจากรายชื่อบุคลากร --</option>
                {state.staffOptions.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.position})
                  </option>
                ))}
              </select>
            </label>

            {state.authorizedOptions.length > 0 && (
              <label style={{display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', fontWeight: 600}}>
                บัญชีสิทธิ์ผู้ดูแล (ถ้ามี)
                <select
                  aria-label="บัญชีสิทธิ์ผู้ดูแล"
                  value={selectedEmail}
                  onChange={e => setSelectedEmail(e.target.value)}
                  style={{
                    padding: '9px 10px',
                    borderRadius: 9,
                    border: '1px solid #CBD5E1',
                    fontSize: '0.88rem',
                    background: '#FFFFFF',
                  }}
                >
                  <option value="">ผู้เบิกทั่วไป (STAFF)</option>
                  {state.authorizedOptions.map(u => (
                    <option key={u.email} value={u.email}>
                      {u.fullName} · {u.role}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label style={{display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', fontWeight: 600}}>
              <span style={{display: 'inline-flex', alignItems: 'center', gap: 5}}>
                <KeyRound size={14} /> รหัส PIN เจ้าหน้าที่พัสดุ (สำหรับสิทธิ์ ADMIN)
              </span>
              <input
                type="password"
                inputMode="numeric"
                placeholder="เว้นว่างสำหรับผู้เบิกทั่วไป"
                value={pin}
                onChange={e => setPin(e.target.value)}
                style={{
                  padding: '9px 10px',
                  borderRadius: 9,
                  border: '1px solid #CBD5E1',
                  fontSize: '0.88rem',
                }}
              />
            </label>

            <div style={{display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem'}}>
              <label style={{display: 'flex', alignItems: 'center', gap: 8}}>
                <input
                  type="checkbox"
                  checked={notifyRequisition}
                  onChange={e => setNotifyRequisition(e.target.checked)}
                />
                รับแจ้งเตือนใบเบิกวัสดุทาง LINE
              </label>
              <label style={{display: 'flex', alignItems: 'center', gap: 8}}>
                <input
                  type="checkbox"
                  checked={notifyLowStock}
                  onChange={e => setNotifyLowStock(e.target.checked)}
                />
                รับแจ้งเตือนพัสดุใกล้หมดทาง LINE
              </label>
            </div>

            <button
              type="submit"
              className="mi-btn mi-btn-primary"
              disabled={submitting}
              style={{width: '100%', padding: '11px 14px', fontSize: '0.9rem'}}
            >
              {submitting ? 'กำลังผูกบัญชี…' : 'ยืนยันผูกบัญชีและเข้าใช้งาน'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
