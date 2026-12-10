'use client';

import {useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {Draft} from '@/lib/document';
import {buildDraftAuditDigest} from '@/lib/document-audit-text';

interface ProofreadFinding {
  severity: 'error' | 'warning' | 'suggestion';
  category: string;
  excerpt?: string;
  issue: string;
  suggestion: string;
}

interface ProofreadResponse {
  mode: 'ai' | 'offline';
  model?: string;
  overallScore: number;
  readiness: 'ready' | 'minor_fixes' | 'needs_review';
  summary: string;
  findings: ProofreadFinding[];
  checkedAt: string;
  error?: string;
}

const SEVERITY_STYLE = {
  error: {bg: '#FEF2F2', border: '#FECACA', fg: '#991B1B', label: 'ต้องแก้ไข', Icon: ShieldAlert},
  warning: {bg: '#FFFBEB', border: '#FDE68A', fg: '#92400E', label: 'ควรตรวจ', Icon: AlertTriangle},
  suggestion: {bg: '#EFF6FF', border: '#BFDBFE', fg: '#1E40AF', label: 'ข้อเสนอแนะ', Icon: Info},
} as const;

export function CoreAiProofreadPanel({draft}: {draft: Draft}) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ProofreadResponse | null>(null);
  const [error, setError] = useState('');

  async function runProofread() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/documents/ai-proofread', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          type: draft.type,
          subject: draft.subject,
          to: draft.recipient,
          date: draft.date,
          number: draft.number,
          department: draft.department,
          body: draft.body,
          background: draft.background,
          legalBasis: draft.legalBasis,
          facts: draft.facts,
          consideration: draft.consideration,
          proposal: draft.proposal,
          signerName: draft.signer,
          signerTitle: draft.position,
          extraContent:
            draft.type === 'tor' || draft.type === 'plan' || draft.type === 'minutes'
              ? buildDraftAuditDigest(draft, 8000)
              : '',
        }),
      });
      const json = (await res.json()) as ProofreadResponse;
      if (!res.ok) throw new Error(json.error || 'ตรวจทานเอกสารไม่สำเร็จ');
      setResult(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ตรวจทานเอกสารไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  const readinessMeta =
    result?.readiness === 'ready'
      ? {label: 'พร้อมเสนอเซ็น', bg: '#DCFCE7', fg: '#166534', dot: '#16A34A'}
      : result?.readiness === 'needs_review'
        ? {label: 'ควรแก้ไขก่อนส่ง', bg: '#FEE2E2', fg: '#991B1B', dot: '#DC2626'}
        : {label: 'ควรปรับเล็กน้อย', bg: '#FEF3C7', fg: '#92400E', dot: '#D97706'};

  return (
    <div
      style={{
        marginTop: 12,
        padding: 12,
        borderRadius: 10,
        background: '#F2F4F7',
        border: '1px solid #CBD5E1',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 7}}>
          <Sparkles size={16} strokeWidth={1.75} style={{color: '#1D4ED8'}} />
          <strong style={{fontSize: 13.5, color: '#0F172A'}}>ตรวจทานภาษาราชการและตัวเลขด้วย AI</strong>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void runProofread()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            borderRadius: 8,
            border: '1px solid #1E3A8A',
            background: '#1E3A8A',
            color: '#FFFFFF',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: loading ? 'wait' : 'pointer',
          }}
        >
          {loading ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} strokeWidth={1.75} />}
          {loading ? 'กำลังตรวจทาน…' : result ? 'ตรวจทานอีกครั้ง' : 'ตรวจทานด้วย AI'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            background: '#FEE2E2',
            color: '#991B1B',
            fontSize: 12.5,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <AlertTriangle size={14} strokeWidth={1.75} style={{flexShrink: 0}} />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              padding: '8px 10px',
              borderRadius: 8,
              background: '#FFFFFF',
              border: '1px solid #E2E8F0',
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '2px 9px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  background: readinessMeta.bg,
                  color: readinessMeta.fg,
                }}
              >
                <span style={{width: 6, height: 6, borderRadius: '50%', background: readinessMeta.dot}} />
                {readinessMeta.label}
              </span>
              <span style={{fontSize: 12.5, fontWeight: 700, color: '#0F172A', fontVariantNumeric: 'tabular-nums'}}>
                คะแนนความเรียบร้อย {result.overallScore} / 100
              </span>
            </div>
            <span style={{fontSize: 11.5, color: '#64748B'}}>
              {result.mode === 'ai' ? 'ตรวจโดย Gemini AI' : 'โหมดตรวจเบื้องต้นในเครื่อง'}
            </span>
          </div>

          <p style={{margin: 0, fontSize: 12.5, color: '#334155', lineHeight: 1.55}}>{result.summary}</p>

          {result.findings.length === 0 ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 10px',
                borderRadius: 8,
                background: '#DCFCE7',
                color: '#166534',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={15} strokeWidth={1.75} />
              ไม่พบจุดผิดพลาดด้านคำสะกด ภาษาราชการ หรือความสอดคล้องของข้อมูล
            </div>
          ) : (
            <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
              {result.findings.map((f, idx) => {
                const st = SEVERITY_STYLE[f.severity] || SEVERITY_STYLE.suggestion;
                const Icon = st.Icon;
                return (
                  <div
                    key={idx}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: st.bg,
                      border: `1px solid ${st.border}`,
                      color: st.fg,
                      fontSize: 12.5,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700}}>
                      <Icon size={14} strokeWidth={1.75} style={{flexShrink: 0}} />
                      <span>[{f.category}] {f.issue}</span>
                    </div>
                    {f.excerpt && (
                      <div style={{fontSize: 12, opacity: 0.9, fontStyle: 'italic'}}>
                        ข้อความที่พบ: “{f.excerpt}”
                      </div>
                    )}
                    <div style={{fontSize: 12, color: '#0F172A'}}>
                      <strong>คำแนะนำ:</strong> {f.suggestion}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
