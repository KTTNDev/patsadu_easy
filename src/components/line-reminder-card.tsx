'use client';

import {useEffect, useState} from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  KeyRound,
  Loader2,
  Save,
  Send,
} from 'lucide-react';

interface LineReminderStatus {
  hasToken: boolean;
  tokenSource: 'db' | 'env' | 'none';
  autoDaily: boolean;
  lastAutoSentDate: string;
  recipients: Array<{name: string; lineUserId: string}>;
  dueCount: number;
  message?: string;
  error?: string;
}

export function LineReminderCard() {
  const [data, setData] = useState<LineReminderStatus | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [autoDaily, setAutoDaily] = useState(true);
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/settings/line-reminders', {cache: 'no-store'})
      .then(r => r.json())
      .then((d: LineReminderStatus) => {
        if (!active) return;
        setData(d);
        setAutoDaily(Boolean(d.autoDaily));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function saveConfig() {
    setBusy('save');
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/settings/line-reminders', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          action: 'saveConfig',
          accessToken: tokenInput.trim() || undefined,
          autoDaily,
        }),
      });
      const json = (await res.json()) as LineReminderStatus;
      if (!res.ok) throw new Error(json.error || 'บันทึกไม่สำเร็จ');
      setData(json);
      setTokenInput('');
      setNotice(json.message || 'บันทึกการตั้งค่าแล้ว');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setBusy(null);
    }
  }

  async function sendTest() {
    setBusy('test');
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/settings/line-reminders', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          action: 'sendTest',
          accessToken: tokenInput.trim() || undefined,
        }),
      });
      const json = (await res.json()) as LineReminderStatus;
      if (!res.ok) throw new Error(json.error || 'ส่งข้อความทดสอบไม่สำเร็จ');
      setData(json);
      setTokenInput('');
      setNotice(json.message || 'ส่งการ์ดทดสอบเข้า LINE เรียบร้อยแล้ว');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ส่งข้อความทดสอบไม่สำเร็จ');
    } finally {
      setBusy(null);
    }
  }

  const ready = Boolean(data?.hasToken && (data?.recipients.length ?? 0) > 0);

  return (
    <section
      aria-label="ตั้งค่าและทดสอบแจ้งเตือนลายแทงเข้า LINE"
      style={{
        marginBottom: 18,
        padding: 16,
        borderRadius: 12,
        background: '#F2F4F7',
        border: '1px solid #CBD5E1',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
          <BellRing size={18} strokeWidth={1.75} style={{color: '#16A34A'}} />
          <h3 style={{margin: 0, fontSize: 15, fontWeight: 700, color: '#0F172A'}}>
            แจ้งเตือนลายแทงออกเลขเข้า LINE (อัตโนมัติประจำวัน & ทดสอบส่ง)
          </h3>
        </div>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 600,
            padding: '3px 10px',
            borderRadius: 999,
            background: ready ? '#DCFCE7' : '#FEF3C7',
            color: ready ? '#166534' : '#92400E',
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: ready ? '#16A34A' : '#D97706',
            }}
          />
          {ready ? 'พร้อมส่งเข้า LINE' : 'รอใส่ LINE Access Token'}
        </span>
      </div>

      {data && (
        <div style={{fontSize: 12.5, color: '#475569', display: 'flex', gap: 14, flexWrap: 'wrap'}}>
          <span>
            บัญชี LINE ที่ผูกไว้:{' '}
            <strong style={{color: '#0F172A'}}>
              {data.recipients.length > 0 ? data.recipients.map(r => r.name).join(', ') : 'ยังไม่มี'}
            </strong>
          </span>
          <span>
            สถานะ Token:{' '}
            <strong style={{color: data.hasToken ? '#166534' : '#B45309'}}>
              {data.hasToken ? 'บันทึกไว้แล้ว' : 'ยังไม่ได้ตั้งค่า'}
            </strong>
          </span>
        </div>
      )}

      <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
        <label htmlFor="line-token-input" style={{fontSize: 13, fontWeight: 600, color: '#334155', display: 'inline-flex', alignItems: 'center', gap: 6}}>
          <KeyRound size={14} strokeWidth={1.75} />
          LINE Channel Access Token (Long-lived)
        </label>
        <input
          id="line-token-input"
          type="password"
          value={tokenInput}
          onChange={e => setTokenInput(e.target.value)}
          placeholder={data?.hasToken ? 'บันทึกไว้แล้ว (วางค่าใหม่เฉพาะเมื่อต้องการเปลี่ยน)' : 'วาง LINE Channel Access Token จาก LINE Developers Console'}
          style={{
            padding: '8px 11px',
            borderRadius: 8,
            border: '1px solid #CBD5E1',
            background: '#FFFFFF',
            fontSize: 13,
            color: '#0F172A',
          }}
        />
      </div>

      <label style={{display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#334155', cursor: 'pointer'}}>
        <input
          type="checkbox"
          checked={autoDaily}
          onChange={e => setAutoDaily(e.target.checked)}
          style={{width: 16, height: 16, margin: 0, flexShrink: 0}}
        />
        ส่งแจ้งเตือนลายแทงออกเลขเข้า LINE อัตโนมัติวันละ 1 ครั้งเมื่อเปิดโปรแกรม (เฉพาะวันที่มีงานถึงกำหนด)
      </label>

      <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void saveConfig()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 12px',
            borderRadius: 8,
            border: '1px solid #CBD5E1',
            background: '#FFFFFF',
            color: '#1E293B',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {busy === 'save' ? <Loader2 size={14} className="spin" /> : <Save size={14} strokeWidth={1.75} />}
          บันทึกการตั้งค่า LINE
        </button>

        <button
          type="button"
          disabled={busy !== null || (!data?.hasToken && !tokenInput.trim())}
          onClick={() => void sendTest()}
          className="primary"
          style={{display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px', fontSize: 13}}
        >
          {busy === 'test' ? <Loader2 size={14} className="spin" /> : <Send size={14} strokeWidth={1.75} />}
          {busy === 'test' ? 'กำลังส่งทดสอบเข้า LINE…' : 'ส่งการ์ดทดสอบเข้า LINE ทันที'}
        </button>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 8,
            background: '#DCFCE7',
            color: '#166534',
            fontSize: 13,
          }}
        >
          <CheckCircle2 size={15} strokeWidth={1.75} style={{flexShrink: 0}} />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 8,
            background: '#FEE2E2',
            color: '#991B1B',
            fontSize: 13,
          }}
        >
          <AlertTriangle size={15} strokeWidth={1.75} style={{flexShrink: 0}} />
          <span>{error}</span>
        </div>
      )}
    </section>
  );
}
