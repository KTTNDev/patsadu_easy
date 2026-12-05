'use client';
import {Suspense, useEffect, useState} from 'react';
import {useRouter, useSearchParams} from 'next/navigation';
import {Delete, LogIn, ShieldAlert} from 'lucide-react';
import {ChalongLoadingOverlay} from '@/components/inventory/ChalongLoadingOverlay';
import {DeveloperCreditFooter} from '@/components/inventory/DeveloperCreditFooter';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'BACK'] as const;

const ERROR_TEXT: Record<string, string> = {
  unauthorized: 'อีเมลนี้ยังไม่มีสิทธิ์เข้าใช้งานระบบ กรุณาติดต่อผู้ดูแลระบบเพื่อเพิ่มชื่อในตาราง AuthorizedUsers',
  cancelled: 'ยกเลิกการเข้าสู่ระบบด้วย Google แล้ว',
  invalid_state: 'เซสชันการเข้าสู่ระบบหมดอายุ กรุณากดเข้าสู่ระบบใหม่อีกครั้ง',
  unverified_email: 'บัญชี Google นี้ยังไม่ได้ยืนยันอีเมล',
  not_configured: 'ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET บนเซิร์ฟเวอร์',
  token_failed: 'ไม่สามารถเชื่อมต่อกับ Google OAuth ได้ กรุณาลองใหม่',
  userinfo_failed: 'ไม่สามารถดึงข้อมูลบัญชี Google ได้ กรุณาลองใหม่',
  server_error: 'เกิดข้อผิดพลาดในการตรวจสอบสิทธิ์ กรุณาลองใหม่อีกครั้ง',
};

function MobileInventoryLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [googleConfigured, setGoogleConfigured] = useState(true);
  const [pinEnabled, setPinEnabled] = useState(false);

  const urlError = searchParams.get('error') ?? '';
  const deniedEmail = searchParams.get('email') ?? '';

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    fetch('/api/inventory/auth/me', {cache: 'no-store'})
      .then(r => (r.ok ? r.json() : null))
      .then((data: {googleConfigured?: boolean; pinEnabled?: boolean} | null) => {
        if (!data) return;
        setGoogleConfigured(Boolean(data.googleConfigured));
        setPinEnabled(Boolean(data.pinEnabled));
      })
      .catch(() => undefined);
  }, []);

  async function submitPin(value: string) {
    if (!value.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/inventory/auth/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({pin: value}),
      });
      const data = (await res.json().catch(() => ({}))) as {ok?: boolean; error?: string};
      if (!res.ok) {
        setError(data.error || 'รหัส PIN ไม่ถูกต้อง');
        setPin('');
        return;
      }
      router.replace('/m/inventory');
      router.refresh();
    } catch {
      setError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่');
    } finally {
      setBusy(false);
    }
  }

  function handleKey(k: (typeof KEYS)[number]) {
    setError('');
    if (k === 'C') {
      setPin('');
      return;
    }
    if (k === 'BACK') {
      setPin(prev => prev.slice(0, -1));
      return;
    }
    if (pin.length >= 12) return;
    setPin(prev => prev + k);
  }

  const displayError =
    error ||
    (urlError
      ? `${ERROR_TEXT[urlError] || 'เข้าสู่ระบบไม่สำเร็จ'}${deniedEmail ? ` (${deniedEmail})` : ''}`
      : '');

  return (
    <main
      style={{
        minHeight: '100dvh',
        background: '#fafafa',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <ChalongLoadingOverlay visible={busy} label="กำลังตรวจสอบสิทธิ์และเข้าสู่ระบบ…" />
      <section
        style={{
          width: '100%',
          maxWidth: 372,
          background: '#fff',
          border: '1px solid rgba(228, 228, 231, 0.9)',
          borderRadius: 20,
          padding: 24,
          boxShadow: '0 10px 28px rgba(24, 24, 27, 0.06)',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          alignItems: 'center',
        }}
      >
        <img
          src="/icons/work-inventory-logo.jpg"
          alt="ทำงาน ทำงาน ทำงาน — คลังพัสดุฉลอง"
          width={72}
          height={72}
          style={{
            width: 72,
            height: 72,
            borderRadius: 18,
            objectFit: 'cover',
            border: '1px solid rgba(228, 228, 231, 0.9)',
            boxShadow: '0 8px 20px rgba(15, 23, 42, 0.14)',
          }}
        />

        <div style={{textAlign: 'center'}}>
          <h1 style={{margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#18181b'}}>
            คลังพัสดุกองสวัสดิการสังคม
          </h1>
          <p style={{margin: '4px 0 0', fontSize: '0.8rem', color: '#71717a'}}>
            เทศบาลตำบลฉลอง · ยืนยันตัวตนก่อนเข้าใช้งาน
          </p>
        </div>

        {displayError && (
          <div
            role="alert"
            style={{
              width: '100%',
              background: '#fef2f2',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              color: '#991b1b',
              borderRadius: 12,
              padding: '10px 12px',
              fontSize: '0.78rem',
              lineHeight: 1.45,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
            }}
          >
            <ShieldAlert size={16} style={{flexShrink: 0, marginTop: 1}} />
            <span>{displayError}</span>
          </div>
        )}

        {googleConfigured && (
          <a
            href="/api/inventory/auth/google"
            onClick={() => setBusy(true)}
            style={{
              width: '100%',
              minHeight: 46,
              borderRadius: 12,
              background: '#18181b',
              color: '#fff',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              fontSize: '0.9rem',
              fontWeight: 700,
              boxShadow: '0 4px 14px rgba(24, 24, 27, 0.16)',
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.2-4.8 9.2-7.3 0-.5-.1-.9-.1-1.3H12z"
              />
            </svg>
            <span>เข้าสู่ระบบด้วย Google</span>
          </a>
        )}

        {(pinEnabled || !googleConfigured) && (
          <>
            {googleConfigured && (
              <div style={{fontSize: '0.72rem', color: '#a1a1aa'}}>หรือกรอกรหัส PIN</div>
            )}

            <input
              type="password"
              inputMode="numeric"
              aria-label="รหัส PIN เข้าใช้งาน"
              value={pin}
              onChange={e => {
                setError('');
                setPin(e.target.value.replace(/\D/g, '').slice(0, 12));
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') void submitPin(pin);
              }}
              placeholder="กรอกรหัส PIN"
              style={{
                width: '100%',
                height: 46,
                textAlign: 'center',
                fontSize: '1.25rem',
                letterSpacing: '0.28em',
                borderRadius: 12,
                border: '1px solid #d4d4d8',
                background: '#fafafa',
                color: '#18181b',
              }}
            />

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 8,
                width: '100%',
              }}
            >
              {KEYS.map(k => (
                <button
                  key={k}
                  type="button"
                  disabled={busy}
                  onClick={() => handleKey(k)}
                  style={{
                    height: 48,
                    borderRadius: 12,
                    border: '1px solid rgba(228, 228, 231, 0.9)',
                    background: k === 'C' || k === 'BACK' ? '#f4f4f5' : '#fff',
                    color: '#18181b',
                    fontSize: '1rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {k === 'BACK' ? <Delete size={18} /> : k}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={busy || !pin}
              onClick={() => void submitPin(pin)}
              style={{
                width: '100%',
                minHeight: 46,
                borderRadius: 12,
                border: 0,
                background: '#047857',
                color: '#fff',
                fontSize: '0.92rem',
                fontWeight: 700,
                cursor: busy || !pin ? 'not-allowed' : 'pointer',
                opacity: busy || !pin ? 0.55 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <LogIn size={17} />
              <span>เข้าสู่ระบบด้วย PIN</span>
            </button>
          </>
        )}
      </section>
      <div style={{width: '100%', maxWidth: 372}}>
        <DeveloperCreditFooter compact />
      </div>
    </main>
  );
}

export default function MobileInventoryPinLoginPage() {
  return (
    <Suspense fallback={null}>
      <MobileInventoryLoginInner />
    </Suspense>
  );
}
