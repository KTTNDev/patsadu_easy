'use client';
import {useEffect, useState} from 'react';
import {useRouter} from 'next/navigation';
import {Delete, LogIn} from 'lucide-react';
import {ChalongLoadingOverlay} from '@/components/inventory/ChalongLoadingOverlay';
import {DeveloperCreditFooter} from '@/components/inventory/DeveloperCreditFooter';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'BACK'] as const;

export default function MobileInventoryPinLoginPage() {
  const router = useRouter();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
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
      <ChalongLoadingOverlay visible={busy} label="กำลังตรวจสอบรหัส PIN และเข้าสู่ระบบ…" />
      <section
        style={{
          width: '100%',
          maxWidth: 360,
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
          src="/chalong-logo.jpg"
          alt="ตราเทศบาลตำบลฉลอง จังหวัดภูเก็ต"
          width={68}
          height={68}
          style={{
            width: 68,
            height: 68,
            borderRadius: '9999px',
            objectFit: 'cover',
            border: '1px solid rgba(228, 228, 231, 0.9)',
          }}
        />

        <div style={{textAlign: 'center'}}>
          <h1 style={{margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#18181b'}}>
            คลังพัสดุกองสวัสดิการสังคม
          </h1>
          <p style={{margin: '4px 0 0', fontSize: '0.8rem', color: '#71717a'}}>
            เทศบาลตำบลฉลอง · กรอกรหัส PIN เข้าใช้งาน
          </p>
        </div>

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
          placeholder="••••••"
          style={{
            width: '100%',
            minHeight: 50,
            textAlign: 'center',
            fontSize: '1.5rem',
            letterSpacing: '0.35em',
            borderRadius: 12,
            border: '1.5px solid #cbd5e1',
            background: '#f8fafc',
            color: '#0f172a',
          }}
        />

        {error && (
          <div
            role="alert"
            style={{
              width: '100%',
              background: '#fef2f2',
              border: '1px solid #fca5a5',
              color: '#b91c1c',
              borderRadius: 10,
              padding: '8px 12px',
              fontSize: '0.82rem',
              textAlign: 'center',
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            width: '100%',
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 10,
          }}
        >
          {KEYS.map(k => (
            <button
              key={k}
              type="button"
              disabled={busy}
              aria-label={k === 'BACK' ? 'ลบตัวเลขล่าสุด' : k === 'C' ? 'ล้างรหัส' : `เลข ${k}`}
              onClick={() => handleKey(k)}
              style={{
                minHeight: 54,
                borderRadius: 14,
                border: '1px solid #e2e8f0',
                background: k === 'C' || k === 'BACK' ? '#f1f5f9' : '#fff',
                color: '#0f172a',
                fontSize: k === 'C' ? '0.9rem' : '1.25rem',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {k === 'BACK' ? <Delete size={20} /> : k === 'C' ? 'ล้าง' : k}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={busy || !pin.length}
          onClick={() => void submitPin(pin)}
          style={{
            width: '100%',
            minHeight: 48,
            borderRadius: 12,
            border: 'none',
            background: '#047857',
            color: '#fff',
            fontSize: '0.95rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            cursor: 'pointer',
            opacity: busy || !pin.length ? 0.55 : 1,
          }}
        >
          <LogIn size={18} />
          {busy ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบคลังพัสดุ'}
        </button>
      </section>
      <div style={{width: '100%', maxWidth: 360}}>
        <DeveloperCreditFooter compact />
      </div>
    </main>
  );
}
